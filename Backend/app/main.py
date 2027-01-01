import base64
import json
import os
import re
import threading
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Literal, Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg2 import errors as pg_errors
from psycopg2.extras import Json
from pydantic import BaseModel, Field

from .db import get_conn, query_all, query_one

# Fail closed if JWT_SECRET is missing — never use a hardcoded fallback secret.
JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET environment variable is required. Set it in .env.")
JWT_ALG = "HS256"
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "24"))
JWT_ISSUER = os.getenv("JWT_ISSUER", "srm-rd-portal")
JWT_AUDIENCE = os.getenv("JWT_AUDIENCE", "srm-rd-portal-web")

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if origin.strip()
]

ph = PasswordHasher()
# Precomputed dummy Argon2id hash to equalize timing when an email doesn't exist (prevents timing enumeration).
DUMMY_PASSWORD_HASH = ph.hash("dummy-timing-equalizer-never-matches")
bearer_scheme = HTTPBearer(auto_error=False)

# Explicit safe user column list — NEVER select or return password_hash in API responses.
SAFE_USER_COLS = (
    "id, auth_user_id, user_code, full_name, email, employee_id, register_number, "
    "institution_group, department, supervisor_record_id, scholar_record_id, "
    "must_change_password, token_version, is_active, created_at, updated_at"
)

ENV = os.getenv("ENV", "development").strip().lower()
IS_PROD = ENV in ("prod", "production")

app = FastAPI(
    title="SRM R&D Portal API",
    version="2.0.0",
    docs_url=None if IS_PROD else "/docs",
    redoc_url=None if IS_PROD else "/redoc",
    openapi_url=None if IS_PROD else "/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    if request.method in ("POST", "PUT", "PATCH"):
        body_bytes = await request.body()
        if b"\x00" in body_bytes or b"\\u0000" in body_bytes.lower():
            response = JSONResponse(
                status_code=400,
                content={"detail": "Invalid NUL byte in request payload."},
            )
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
            response.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
            response.headers.setdefault("Cache-Control", "no-store")
            return response
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    is_docs_path = (not IS_PROD) and request.url.path in ("/docs", "/redoc", "/openapi.json")
    if not is_docs_path:
        response.headers.setdefault("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
        response.headers.setdefault("Cache-Control", "no-store")
    if IS_PROD or request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return response


def scope_for_role(role: str) -> str:
    if role in ("chairman", "super_admin"):
        return "ALL"
    if role in ("dean", "deputy_dean", "rd_coordinator"):
        return "GROUP_ALL_DEPARTMENTS"
    return "DEPARTMENT_ONLY"


def norm_group(grp: Optional[str]) -> str:
    if not grp:
        return ""
    return "B.Arch" if grp == "SEAD" else grp


def norm_name(n: Optional[str]) -> str:
    s = re.sub(r"^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)\s*", "", (n or "").strip().lower())
    return re.sub(r"[^a-z0-9]", "", s)


def name_tokens(n: Optional[str]) -> str:
    s = re.sub(r"^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?)\s*", "", (n or "").strip().lower())
    return "|".join(sorted(re.sub(r"[^a-z0-9\s]", " ", s).split()))


def same_person(a: Optional[str], b: Optional[str]) -> bool:
    if not a or not b:
        return False
    return norm_name(a) == norm_name(b) or name_tokens(a) == name_tokens(b)


def parse_uuid(value: str, label: str = "ID") -> str:
    try:
        return str(uuid.UUID(value))
    except (ValueError, TypeError):
        raise HTTPException(status_code=400, detail=f"Invalid {label} format.")


def hash_password(plain: str) -> str:
    return ph.hash(plain)


def verify_password(stored_hash: Optional[str], plain: str) -> tuple[bool, bool]:
    if not stored_hash or not stored_hash.startswith("$argon2"):
        return False, False
    try:
        ph.verify(stored_hash, plain)
        return True, ph.check_needs_rehash(stored_hash)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False, False


def make_token(payload: dict, token_version: int = 1) -> str:
    now = datetime.now(timezone.utc)
    data = dict(payload)
    data.update({
        "ver": int(token_version),
        "iat": now,
        "exp": now + timedelta(hours=JWT_EXPIRE_HOURS),
        "iss": JWT_ISSUER,
        "aud": JWT_AUDIENCE,
        "jti": str(uuid.uuid4()),
    })
    return jwt.encode(data, JWT_SECRET, algorithm=JWT_ALG)


def build_user_obj(user: dict, roles: List[dict]) -> dict:
    primary = next(
        (r for r in roles if r["is_primary"]),
        roles[0]
        if roles
        else {
            "role": "supervisor",
            "institution_group": user["institution_group"],
            "department": user["department"],
        },
    )
    active_role = primary["role"]
    active_group = norm_group(primary["institution_group"] or user["institution_group"] or "ALL")
    return {
        "id": str(user["id"]),
        "userCode": user["user_code"],
        "name": user["full_name"],
        "email": user["email"],
        "employeeId": user["employee_id"] or user["register_number"] or user["user_code"],
        "registerNumber": user["register_number"],
        "role": active_role,
        "roles": [
            {
                "role": r["role"],
                "group": norm_group(r["institution_group"]),
                "department": r["department"] or None,
            }
            for r in roles
        ],
        "group": active_group,
        "department": primary["department"] or user["department"],
        "scope": scope_for_role(active_role),
        "supervisorRecordId": str(user["supervisor_record_id"]) if user.get("supervisor_record_id") else None,
        "scholarRecordId": str(user["scholar_record_id"]) if user.get("scholar_record_id") else None,
        "mustChangePassword": bool(user.get("must_change_password", False)),
    }


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
) -> dict:
    if not credentials or credentials.scheme.lower() != "bearer" or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = credentials.credentials
    try:
        payload = jwt.decode(
            token,
            JWT_SECRET,
            algorithms=[JWT_ALG],
            issuer=JWT_ISSUER,
            audience=JWT_AUDIENCE,
        )
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token payload.")
        parse_uuid(user_id, "user ID")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Invalid authentication token.")

    user = query_one(
        f"SELECT {SAFE_USER_COLS} FROM public.portal_users WHERE id = %s AND is_active = true LIMIT 1",
        (user_id,),
    )
    if not user:
        raise HTTPException(status_code=401, detail="Account is inactive or not found.")
    if payload.get("ver") != int(user.get("token_version") or 1):
        raise HTTPException(status_code=401, detail="Session revoked. Please sign in again.")

    roles = query_all(
        "SELECT * FROM public.portal_user_roles WHERE user_id = %s ORDER BY is_primary DESC",
        (user["id"],),
    )
    return build_user_obj(user, roles)


def user_role_names(user: dict) -> set[str]:
    return {r["role"] for r in (user.get("roles") or [])}


def user_groups_for_role(user: dict, role_name: str) -> set[str]:
    return {norm_group(r.get("group")) for r in (user.get("roles") or []) if r["role"] == role_name}


def require_roles(*allowed_roles: str):
    allowed = set(allowed_roles)

    def _checker(current_user: dict = Depends(get_current_user)) -> dict:
        if not (user_role_names(current_user) & allowed):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return current_user

    return _checker


def enforce_group_access(current_user: dict, target_group: str, allowed_roles: set[str]):
    roles = user_role_names(current_user)
    if "super_admin" in roles or "chairman" in roles:
        return
    tg = norm_group(target_group)
    permitted_groups = set()
    for r in current_user.get("roles") or []:
        if r["role"] in allowed_roles:
            rg = norm_group(r.get("group"))
            if rg == "ALL":
                return
            permitted_groups.add(rg)
    if tg not in permitted_groups:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: you cannot modify data for group '{target_group}'.",
        )


# =====================================================================
# PYDANTIC SCHEMAS
# =====================================================================
class LoginReq(BaseModel):
    identifier: str = Field(..., min_length=1, max_length=254)
    password: str = Field(..., min_length=1, max_length=128)
    selected_group: Optional[str] = Field(default=None, max_length=40)


class ChangePasswordReq(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)


class ReportReq(BaseModel):
    id: Optional[str] = None
    report_type: Optional[str] = "MONTHLY"
    scholar_id: str
    scholar_name: str
    register_number: Optional[str] = None
    supervisor_id: Optional[str] = None
    supervisor_name: Optional[str] = None
    department: Optional[str] = None
    business_unit: Optional[str] = "E&T"
    group_name: Optional[str] = None
    month_year: Optional[str] = None
    period: Optional[str] = None
    status: Optional[str] = "DRAFT"
    report_data: Dict[str, Any] = {}


class ScholarStatusReq(BaseModel):
    register_number: Optional[str] = None
    scholar_name: str
    supervisor_name: Optional[str] = None
    department: Optional[str] = None
    business_unit: Optional[str] = None
    current_status: str


class SupScholarReq(BaseModel):
    scholar_name: str
    register_number: Optional[str] = None
    department: str
    business_unit: str
    supervisor_name: str
    category: Optional[str] = "Full-time"
    year_of_enrollment: Optional[int] = 2026
    current_status: Optional[str] = "Ongoing"


RoleLiteral = Literal[
    "scholar", "supervisor", "hod", "rd_coordinator",
    "deputy_dean", "dean", "chairman", "super_admin",
]
GroupLiteral = Literal["FLABS", "E&T", "Management", "B.Arch", "SEAD", "EEC", "SRMDC", "ALL"]


class AdminUserReq(BaseModel):
    full_name: str
    email: Optional[str] = None
    employee_or_reg: Optional[str] = None
    institution_group: GroupLiteral
    department: Optional[str] = None
    roles: List[RoleLiteral]
    is_active: bool = True
    password: Optional[str] = None
    supervisor_name: Optional[str] = None
    scholar_mode: Optional[str] = "Full-time"
    scholar_year: Optional[int] = 2026
    scholar_record_id: Optional[str] = None


class PublicationReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    paper_title: str = Field(..., min_length=1, max_length=500)
    author: Optional[str] = None
    publication_date: Optional[str] = None
    indexing_type: Optional[str] = "Scopus"
    quartile: Optional[str] = None
    impact_factor: Optional[str] = None
    doi: Optional[str] = None
    publication_link: Optional[str] = None
    publisher: Optional[str] = None
    issn: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class PatentReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    patent_title: str = Field(..., min_length=1, max_length=500)
    applicant_name: Optional[str] = None
    inventors: Optional[str] = None
    patent_category: Optional[str] = "Utility"
    patent_status: Optional[str] = "Filed"
    patent_filing_date: Optional[str] = None
    patent_published_date: Optional[str] = None
    granted_date: Optional[str] = None
    status_of_commercialization: Optional[str] = "No"
    proof_link: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class FundedReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    project_title: str = Field(..., min_length=1, max_length=500)
    principal_investigator: Optional[str] = None
    co_investigators: Optional[str] = None
    funding_agency: Optional[str] = None
    amount: Optional[str] = None
    duration: Optional[str] = None
    status: Optional[str] = "Submitted"
    scheme: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class ConsultancyReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    project_title: str = Field(..., min_length=1, max_length=500)
    faculty_name: Optional[str] = None
    faculty_designation: Optional[str] = None
    faculty_erp_id: Optional[str] = None
    client_name: Optional[str] = None
    funding_agency: Optional[str] = None
    amount: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    status: Optional[str] = "Ongoing"
    raw_data: Dict[str, Any] = {}


class SupervisorReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    employee_id: str = Field(..., min_length=1, max_length=60)
    supervisor_name: str = Field(..., min_length=1, max_length=200)
    year_of_phd: Optional[str] = None
    discipline: Optional[str] = None
    research_area: Optional[str] = None
    proof_link: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class ScholarReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    register_number: str = Field(..., min_length=1, max_length=60)
    application_number: Optional[str] = None
    scholar_name: str = Field(..., min_length=1, max_length=200)
    programme: Optional[str] = "Ph.D"
    supervisor_name: Optional[str] = None
    year_of_enrollment: Optional[int] = Field(default=2026, ge=2000, le=2035)
    category: Optional[str] = "Full-time"
    research_area: Optional[str] = None
    status: Optional[str] = "Ongoing"
    proof_link: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class AwardReq(BaseModel):
    business_unit: str = Field(..., min_length=1, max_length=40)
    department: str = Field(..., min_length=1, max_length=120)
    year: int = Field(..., ge=2000, le=2035)
    award_id: Optional[str] = None
    faculty_name: str = Field(..., min_length=1, max_length=200)
    award_name: str = Field(..., min_length=1, max_length=500)
    awarding_org: Optional[str] = None
    award_category: Optional[str] = "State"
    proof_link: Optional[str] = None
    raw_data: Dict[str, Any] = {}


# =====================================================================
# PUBLIC & AUTH ENDPOINTS
# =====================================================================
@app.get("/api/health")
def health():
    return {"status": "ok", "database": "postgresql"}


# API4: Thread-safe sliding-window rate limiter for failed logins (per client IP + per email).
LOGIN_MAX_FAILS = int(os.getenv("LOGIN_MAX_FAILS", "6"))
LOGIN_WINDOW_SEC = int(os.getenv("LOGIN_WINDOW_SEC", "60"))
TRUST_PROXY_HEADERS = os.getenv("TRUST_PROXY_HEADERS", "false").strip().lower() in ("1", "true", "yes")
LOGIN_MAX_TRACKED_KEYS = int(os.getenv("LOGIN_MAX_TRACKED_KEYS", "10000"))
MAX_REPORT_DATA_BYTES = int(os.getenv("MAX_REPORT_DATA_BYTES", str(5 * 1024 * 1024)))  # 5 MB JSON
MAX_PDF_PROOF_BYTES = int(os.getenv("MAX_PDF_PROOF_BYTES", str(1 * 1024 * 1024)))  # 1 MB PDF

_login_fails: Dict[str, deque] = defaultdict(deque)
_login_lock = threading.Lock()
_login_last_prune = 0.0


def _client_ip(request: Request) -> str:
    if TRUST_PROXY_HEADERS:
        fwd = request.headers.get("x-forwarded-for")
        if fwd:
            # Use rightmost hop appended by the trusted proxy (client cannot spoof the end).
            return fwd.split(",")[-1].strip()
    return request.client.host if request.client else "unknown"


def _prune_login_fails_unlocked(now: float):
    global _login_last_prune
    if now - _login_last_prune < LOGIN_WINDOW_SEC and len(_login_fails) < LOGIN_MAX_TRACKED_KEYS:
        return
    _login_last_prune = now
    expired_keys = []
    for k, q in _login_fails.items():
        while q and now - q[0] > LOGIN_WINDOW_SEC:
            q.popleft()
        if not q:
            expired_keys.append(k)
    for k in expired_keys:
        _login_fails.pop(k, None)
    if len(_login_fails) > LOGIN_MAX_TRACKED_KEYS:
        for k in list(_login_fails.keys())[: len(_login_fails) - LOGIN_MAX_TRACKED_KEYS]:
            _login_fails.pop(k, None)


def _rate_keys(ip: str, email: Optional[str] = None) -> List[str]:
    keys = [f"ip:{ip}"]
    if email:
        keys.append(f"email:{email.strip().lower()}")
    return keys


def _check_login_rate_limit(ip: str, email: Optional[str] = None):
    now = time.monotonic()
    with _login_lock:
        _prune_login_fails_unlocked(now)
        for key in _rate_keys(ip, email):
            q = _login_fails.get(key)
            if not q:
                continue
            while q and now - q[0] > LOGIN_WINDOW_SEC:
                q.popleft()
            if not q:
                _login_fails.pop(key, None)
                continue
            if len(q) >= LOGIN_MAX_FAILS:
                retry_after = max(1, int(LOGIN_WINDOW_SEC - (now - q[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many failed login attempts. Please try again later.",
                    headers={"Retry-After": str(retry_after)},
                )


def _record_login_failure(ip: str, email: Optional[str] = None):
    now = time.monotonic()
    with _login_lock:
        _prune_login_fails_unlocked(now)
        for key in _rate_keys(ip, email):
            _login_fails[key].append(now)


def _clear_login_failures(ip: str, email: Optional[str] = None):
    with _login_lock:
        for key in _rate_keys(ip, email):
            _login_fails.pop(key, None)


MAX_RAW_DATA_BYTES = int(os.getenv("MAX_RAW_DATA_BYTES", str(64 * 1024)))  # 64 KB


def _validate_raw_data_size(raw_data: Dict[str, Any]):
    if len(json.dumps(raw_data or {}).encode("utf-8")) > MAX_RAW_DATA_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Metadata payload (raw_data) exceeds the 64 KB maximum size.",
        )


def _validate_report_payload_sizes(report_data: Dict[str, Any]):
    raw_len = len(json.dumps(report_data or {}).encode("utf-8"))
    if raw_len > MAX_REPORT_DATA_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Report payload exceeds the 5 MB maximum size.",
        )
    for key in ("confRows", "journalRows", "patentRows"):
        rows = (report_data or {}).get(key)
        if not isinstance(rows, list):
            continue
        for row in rows:
            if not isinstance(row, dict):
                continue
            url = row.get("proofDataUrl")
            if not url:
                continue
            if not isinstance(url, str) or not url.startswith("data:application/pdf;base64,"):
                raise HTTPException(status_code=400, detail="Proof attachments must be valid PDF files.")
            b64_part = url.split(",", 1)[1]
            try:
                pdf_bytes = base64.b64decode(b64_part, validate=True)
            except Exception:
                raise HTTPException(status_code=400, detail="Invalid base64 PDF attachment.")
            if len(pdf_bytes) > MAX_PDF_PROOF_BYTES:
                raise HTTPException(
                    status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                    detail="Each proof PDF must be 1 MB or smaller.",
                )
            if not pdf_bytes.startswith(b"%PDF-"):
                raise HTTPException(status_code=400, detail="Uploaded proof file is not a valid PDF document.")


@app.post("/api/auth/login")
def login(req: LoginReq, request: Request):
    ip = _client_ip(request)
    ident = req.identifier.strip()
    email_key = ident.lower() if "@" in ident else None
    _check_login_rate_limit(ip, email_key)
    if not ident or not req.password:
        raise HTTPException(status_code=400, detail="Please enter your email ID and password.")

    if "@" not in ident:
        raise HTTPException(status_code=400, detail="Please sign in with your official email ID.")

    user = query_one(
        f"""
        SELECT {SAFE_USER_COLS}, password_hash
        FROM public.portal_users
        WHERE is_active = true
          AND LOWER(email) = LOWER(%s)
        LIMIT 1
        """,
        (ident,),
    )
    if not user:
        verify_password(DUMMY_PASSWORD_HASH, req.password)
        _record_login_failure(ip, email_key)
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    ok, needs_rehash = verify_password(user.get("password_hash"), req.password)
    if not ok:
        _record_login_failure(ip, email_key)
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    _clear_login_failures(ip, email_key)

    if needs_rehash:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE public.portal_users SET password_hash = %s, updated_at = NOW() WHERE id = %s",
                    (hash_password(req.password), user["id"]),
                )
                conn.commit()

    roles = query_all(
        "SELECT * FROM public.portal_user_roles WHERE user_id = %s ORDER BY is_primary DESC",
        (user["id"],),
    )
    is_global = any(r["role"] in ("chairman", "super_admin") for r in roles) or user["institution_group"] == "ALL"

    if not is_global and req.selected_group:
        norm_g = norm_group(req.selected_group)
        matches = (user["institution_group"] in (norm_g, req.selected_group)) or any(
            r["institution_group"] in (norm_g, req.selected_group) for r in roles
        )
        if not matches:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied: this account belongs to {user['institution_group']}, not {req.selected_group}.",
            )

    user_obj = build_user_obj(user, roles)
    token = make_token({"sub": user_obj["id"], "role": user_obj["role"]}, int(user.get("token_version") or 1))
    return {"token": token, "user": user_obj}


@app.get("/api/auth/me")
def get_me(current_user: dict = Depends(get_current_user)):
    return current_user


@app.post("/api/auth/change-password")
def change_password(req: ChangePasswordReq, current_user: dict = Depends(get_current_user)):
    if not req.current_password or not req.new_password:
        raise HTTPException(status_code=400, detail="Current and new passwords are required.")
    if len(req.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")
    if req.new_password == req.current_password:
        raise HTTPException(status_code=400, detail="New password must be different from the current password.")

    row = query_one("SELECT password_hash FROM public.portal_users WHERE id = %s", (current_user["id"],))
    if not row:
        raise HTTPException(status_code=404, detail="User not found.")

    ok, _ = verify_password(row.get("password_hash"), req.current_password)
    if not ok:
        raise HTTPException(status_code=401, detail="Current password is incorrect.")

    new_hash = hash_password(req.new_password)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE public.portal_users
                SET password_hash = %s,
                    must_change_password = false,
                    token_version = token_version + 1,
                    updated_at = NOW()
                WHERE id = %s
                RETURNING token_version
                """,
                (new_hash, current_user["id"]),
            )
            new_ver = cur.fetchone()["token_version"]
            conn.commit()
    new_token = make_token({"sub": current_user["id"], "role": current_user["role"]}, int(new_ver))
    return {"status": "ok", "message": "Password updated successfully.", "token": new_token}


# =====================================================================
# DASHBOARD (AUTHENTICATED)
# =====================================================================
ALLOWED_SUP_RAW_KEYS = (
    "Designation", "designation", "designation_name", "Position",
    "Maximum Scholar Capacity", "max_capacity",
)


def _strip_raw(rows: List[dict], keep_sup_keys: bool = False) -> List[dict]:
    out = []
    for r in rows:
        item = {k: v for k, v in r.items() if k != "raw_data"}
        if keep_sup_keys and isinstance(r.get("raw_data"), dict):
            item["raw_data"] = {k: v for k, v in r["raw_data"].items() if k in ALLOWED_SUP_RAW_KEYS}
        out.append(item)
    return out


def _user_permitted_groups(current_user: dict) -> Optional[set[str]]:
    roles = user_role_names(current_user)
    if roles & {"chairman", "super_admin"}:
        return None  # All groups
    groups = set()
    for r in current_user.get("roles") or []:
        g = norm_group(r.get("group"))
        if g == "ALL":
            return None
        if g:
            groups.add(g)
    return groups


@app.get("/api/dashboard/all")
def dashboard_all(current_user: dict = Depends(get_current_user)):
    roles = user_role_names(current_user)
    permitted_groups = _user_permitted_groups(current_user)
    is_scholar_only = roles == {"scholar"}

    def _by_group(rows: List[dict]) -> List[dict]:
        if permitted_groups is None:
            return rows
        return [r for r in rows if norm_group(r.get("business_unit")) in permitted_groups]

    if is_scholar_only:
        user_reg = (current_user.get("registerNumber") or "").strip().upper()
        user_sch_id = current_user.get("scholarRecordId")
        def _is_me(r: dict) -> bool:
            if user_sch_id and str(r.get("id")) == str(user_sch_id):
                return True
            rr = (r.get("register_number") or "").strip().upper()
            if user_reg and rr and rr == user_reg:
                return True
            return bool(norm_name(current_user.get("name"))) and same_person(r.get("scholar_name"), current_user.get("name"))
        scholars = [r for r in query_all("SELECT * FROM public.research_scholars") if _is_me(r)]
        statuses = [r for r in query_all("SELECT * FROM public.scholar_current_status") if _is_me(r)]
        return {
            "publications": [],
            "patents": [],
            "funded_projects": [],
            "consultancy_projects": [],
            "research_supervisors": [],
            "research_scholars": _strip_raw(scholars),
            "scholar_current_status": _strip_raw(statuses),
            "research_awards": [],
            "faculty_counts": [],
        }

    return {
        "publications": _strip_raw(_by_group(query_all("SELECT * FROM public.publications"))),
        "patents": _strip_raw(_by_group(query_all("SELECT * FROM public.patents"))),
        "funded_projects": _strip_raw(_by_group(query_all("SELECT * FROM public.funded_projects"))),
        "consultancy_projects": _strip_raw(_by_group(query_all("SELECT * FROM public.consultancy_projects"))),
        "research_supervisors": _strip_raw(_by_group(query_all("SELECT * FROM public.research_supervisors")), keep_sup_keys=True),
        "research_scholars": _strip_raw(_by_group(query_all("SELECT * FROM public.research_scholars"))),
        "scholar_current_status": _strip_raw(_by_group(query_all("SELECT * FROM public.scholar_current_status"))),
        "research_awards": _strip_raw(_by_group(query_all("SELECT * FROM public.research_awards"))),
        "faculty_counts": _strip_raw(_by_group(query_all("SELECT * FROM public.faculty_counts"))),
    }


# =====================================================================
# SCHOLAR REPORTS & APPROVAL WORKFLOW
# =====================================================================
def is_report_owner(report: dict, user: dict) -> bool:
    if report.get("scholar_id") and str(report["scholar_id"]) == str(user.get("id")):
        return True
    user_reg = (user.get("registerNumber") or "").strip().upper()
    rep_reg = (report.get("register_number") or "").strip().upper()
    if user_reg and rep_reg and user_reg == rep_reg:
        return True
    return norm_name(report.get("scholar_name")) == norm_name(user.get("name")) and bool(norm_name(user.get("name")))


@app.get("/api/reports")
def list_reports(current_user: dict = Depends(get_current_user)):
    rows = query_all("SELECT * FROM public.monthly_reports ORDER BY updated_at DESC")
    roles = user_role_names(current_user)
    if roles & {"chairman", "super_admin"}:
        return [r for r in rows if r.get("status") != "DRAFT" or is_report_owner(r, current_user)]

    visible = []
    for r in rows:
        is_owner = is_report_owner(r, current_user)
        if is_owner:
            visible.append(r)
            continue
        # Never expose another scholar's unsubmitted DRAFT report.
        if r.get("status") == "DRAFT":
            continue
        bu = norm_group(r.get("business_unit"))
        dept = r.get("department") or ""
        is_daily = (r.get("report_type") or "MONTHLY").upper() != "MONTHLY"
        if "supervisor" in roles and same_person(r.get("supervisor_name"), current_user.get("name")):
            visible.append(r)
            continue
        # Daily reports stop at Supervisor verification — do not route to HOD / Deputy Dean / Dean / R&D Coordinator.
        if is_daily:
            continue
        if "hod" in roles:
            for ur in current_user.get("roles") or []:
                if ur["role"] == "hod" and norm_group(ur.get("group")) == bu:
                    if not ur.get("department") or ur.get("department") == dept:
                        visible.append(r)
                        break
            else:
                pass
            if visible and visible[-1] is r:
                continue
        if roles & {"dean", "deputy_dean", "rd_coordinator"}:
            grp_set = (
                user_groups_for_role(current_user, "dean")
                | user_groups_for_role(current_user, "deputy_dean")
                | user_groups_for_role(current_user, "rd_coordinator")
            )
            if bu in grp_set or "ALL" in grp_set:
                visible.append(r)
    return visible


def _can_review_report_as_role(current_user: dict, role_name: str, target_bu: str, target_dept: str, target_sup: str) -> bool:
    bu = norm_group(target_bu)
    if role_name == "supervisor":
        return "supervisor" in user_role_names(current_user) and same_person(target_sup, current_user.get("name"))
    if role_name == "hod":
        if (current_user.get("email") or "").lower() == "helenp@srmist.edu.in" and bu == "E&T" and (target_dept or "").upper() == "CHEM":
            return False
        for ur in current_user.get("roles") or []:
            if ur["role"] == "hod" and norm_group(ur.get("group")) == bu:
                if not ur.get("department") or (ur.get("department") or "").lower() == (target_dept or "").lower():
                    return True
        return False
    if role_name in ("deputy_dean", "dean"):
        return bu in user_groups_for_role(current_user, role_name)
    return False


@app.post("/api/reports")
def upsert_report(req: ReportReq, current_user: dict = Depends(get_current_user)):
    roles = user_role_names(current_user)
    is_admin = "super_admin" in roles
    next_status = req.status or "DRAFT"

    status_role_map = {
        "DRAFT": {"scholar", "super_admin"},
        "SUBMITTED_TO_SUPERVISOR": {"scholar", "super_admin"},
        "SUPERVISOR_APPROVED": {"supervisor", "super_admin"},
        "HOD_APPROVED": {"hod", "super_admin"},
        "DEPUTY_DEAN_APPROVED": {"deputy_dean", "super_admin"},
        "VERIFIED": {"dean", "super_admin"},
        "RETURNED_TO_SCHOLAR": {"supervisor", "hod", "deputy_dean", "dean", "super_admin"},
    }
    allowed_for_status = status_role_map.get(next_status)
    existing = query_one("SELECT * FROM public.monthly_reports WHERE id = %s LIMIT 1", (req.id,)) if req.id else None

    target_type = ((existing.get("report_type") if existing else req.report_type) or "MONTHLY").upper()
    target_bu = (existing.get("business_unit") if existing else req.business_unit) or ""
    target_dept = (existing.get("department") if existing else req.department) or ""
    target_sup = (existing.get("supervisor_name") if existing else req.supervisor_name) or ""

    # Daily reports only require Supervisor verification (skips HOD / Deputy Dean / Dean).
    if next_status == "VERIFIED" and target_type == "DAILY":
        allowed_for_status = {"supervisor", "super_admin"}
    # Temporary rule: until FLABS Dean is appointed, FLABS Deputy Dean performs final verification for Monthly reports.
    elif next_status == "VERIFIED" and norm_group(target_bu) == "FLABS" and "FLABS" in user_groups_for_role(current_user, "deputy_dean"):
        allowed_for_status = allowed_for_status | {"deputy_dean"}

    if not allowed_for_status or not (roles & allowed_for_status):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You are not permitted to set report status to '{next_status}'.",
        )

    # API6: Enforce strict server-side workflow state machine & lock VERIFIED reports.
    if not existing:
        if next_status not in ("DRAFT", "SUBMITTED_TO_SUPERVISOR"):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"New reports must start as DRAFT or SUBMITTED_TO_SUPERVISOR, not '{next_status}'.",
            )
    else:
        cur_status = existing.get("status") or "DRAFT"
        if cur_status == "VERIFIED":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Verified reports are locked and cannot be modified.",
            )
        if target_type == "DAILY":
            transitions = {
                "DRAFT": {"DRAFT", "SUBMITTED_TO_SUPERVISOR"},
                "RETURNED_TO_SCHOLAR": {"DRAFT", "SUBMITTED_TO_SUPERVISOR"},
                "SUBMITTED_TO_SUPERVISOR": {"VERIFIED", "RETURNED_TO_SCHOLAR"},
            }
        else:
            hod_next = {"DEPUTY_DEAN_APPROVED", "RETURNED_TO_SCHOLAR"}
            if norm_group(target_bu) == "FLABS":
                hod_next.add("VERIFIED")  # Temporary FLABS Deputy Dean direct verification rule
            transitions = {
                "DRAFT": {"DRAFT", "SUBMITTED_TO_SUPERVISOR"},
                "RETURNED_TO_SCHOLAR": {"DRAFT", "SUBMITTED_TO_SUPERVISOR"},
                "SUBMITTED_TO_SUPERVISOR": {"SUPERVISOR_APPROVED", "RETURNED_TO_SCHOLAR"},
                "SUPERVISOR_APPROVED": {"HOD_APPROVED", "RETURNED_TO_SCHOLAR"},
                "HOD_APPROVED": hod_next,
                "DEPUTY_DEAN_APPROVED": {"VERIFIED", "RETURNED_TO_SCHOLAR"},
            }
        if next_status not in transitions.get(cur_status, set()):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Invalid status transition: {cur_status} → {next_status}.",
            )

    # API1/API6: Enforce stage-specific return authority & Daily Report supervisor-only boundary.
    return_role_title = "Super Admin"
    if next_status == "RETURNED_TO_SCHOLAR":
        cur_st = existing.get("status") if existing else "DRAFT"
        if target_type == "DAILY":
            allowed_return_roles = [("supervisor", "Research Supervisor")] if cur_st == "SUBMITTED_TO_SUPERVISOR" else []
        else:
            stage_return_map = {
                "SUBMITTED_TO_SUPERVISOR": [("supervisor", "Research Supervisor")],
                "SUPERVISOR_APPROVED": [("hod", "Head of Department")],
                "HOD_APPROVED": [("deputy_dean", "Deputy Dean Research")],
                "DEPUTY_DEAN_APPROVED": [("dean", "Dean")] + ([("deputy_dean", "Deputy Dean Research")] if norm_group(target_bu) == "FLABS" else []),
            }
            allowed_return_roles = stage_return_map.get(cur_st, [])
        matched_title = next(
            (title for rn, title in allowed_return_roles if _can_review_report_as_role(current_user, rn, target_bu, target_dept, target_sup)),
            None,
        )
        if not is_admin:
            if not matched_title:
                raise HTTPException(
                    status_code=403,
                    detail="Access denied: you can only return a report that is currently pending your review stage.",
                )
            return_role_title = matched_title
        elif matched_title:
            return_role_title = matched_title

    # API1 BOLA: verify object-level ownership & scope server-side.
    if not is_admin:
        if next_status in ("DRAFT", "SUBMITTED_TO_SUPERVISOR"):
            if existing and not is_report_owner(existing, current_user):
                raise HTTPException(status_code=403, detail="Access denied: you can only edit your own reports.")
            if not existing:
                enforce_group_access(current_user, target_bu, {"scholar"})
        elif next_status == "SUPERVISOR_APPROVED" or (next_status == "VERIFIED" and target_type == "DAILY"):
            if not _can_review_report_as_role(current_user, "supervisor", target_bu, target_dept, target_sup):
                raise HTTPException(status_code=403, detail="Access denied: you are not the assigned supervisor for this report.")
        elif next_status == "HOD_APPROVED":
            if not _can_review_report_as_role(current_user, "hod", target_bu, target_dept, target_sup):
                raise HTTPException(status_code=403, detail="Access denied: this report is outside your HOD department scope.")
        elif next_status == "DEPUTY_DEAN_APPROVED":
            if not _can_review_report_as_role(current_user, "deputy_dean", target_bu, target_dept, target_sup):
                raise HTTPException(status_code=403, detail="Access denied: this report is outside your Deputy Dean group scope.")
        elif next_status == "VERIFIED":
            is_grp_dean = _can_review_report_as_role(current_user, "dean", target_bu, target_dept, target_sup)
            is_flabs_dd = norm_group(target_bu) == "FLABS" and _can_review_report_as_role(current_user, "deputy_dean", target_bu, target_dept, target_sup)
            if not (is_grp_dean or is_flabs_dd):
                raise HTTPException(status_code=403, detail="Access denied: this report is outside your Dean verification scope.")

    rid = req.id or f"rpt_{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}"
    submitted_ts = "NOW()" if next_status == "SUBMITTED_TO_SUPERVISOR" else "NULL"
    verified_ts = "NOW()" if next_status == "VERIFIED" else "NULL"

    # For scholar-created reports, derive authoritative identity from JWT/DB rather than trusting client fields.
    eff_scholar_id = existing["scholar_id"] if existing else (current_user.get("registerNumber") or current_user["id"] if not is_admin else req.scholar_id)
    eff_scholar_name = existing["scholar_name"] if existing else (current_user["name"] if not is_admin else req.scholar_name)
    eff_reg_no = existing["register_number"] if existing else (current_user.get("registerNumber") or req.register_number if not is_admin else req.register_number)
    eff_sup_name = existing["supervisor_name"] if existing else req.supervisor_name
    eff_dept = existing["department"] if existing else req.department
    eff_bu = existing["business_unit"] if existing else req.business_unit
    eff_type = existing["report_type"] if existing else req.report_type

    # API6: Prevent duplicate MONTHLY reports for the same scholar & month_year on new creation.
    if not existing and (eff_type or "MONTHLY").upper() == "MONTHLY" and (req.month_year or "").strip():
        if eff_reg_no:
            dup = query_one(
                """SELECT id FROM public.monthly_reports
                   WHERE UPPER(COALESCE(report_type,'MONTHLY')) = 'MONTHLY'
                     AND UPPER(register_number) = UPPER(%s)
                     AND LOWER(TRIM(COALESCE(month_year,''))) = LOWER(TRIM(%s))
                   LIMIT 1""",
                (eff_reg_no, req.month_year),
            )
        else:
            dup = query_one(
                """SELECT id FROM public.monthly_reports
                   WHERE UPPER(COALESCE(report_type,'MONTHLY')) = 'MONTHLY'
                     AND scholar_id = %s
                     AND LOWER(TRIM(COALESCE(month_year,''))) = LOWER(TRIM(%s))
                   LIMIT 1""",
                (eff_scholar_id, req.month_year),
            )
        if dup:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A monthly report for '{req.month_year}' already exists. Please edit your existing report instead.",
            )

    # API3 BOPLA: preserve server-side auditTrail — never trust client-supplied history.
    prev_rd = (existing.get("report_data") or {}) if existing else {}
    prev_status = existing.get("status") if existing else "DRAFT"
    server_trail = list(prev_rd.get("auditTrail") or [])
    incoming_rd = dict(req.report_data or {})
    _validate_report_payload_sizes(incoming_rd)
    client_trail = incoming_rd.pop("auditTrail", None)
    latest_remark = ""
    if isinstance(client_trail, list) and client_trail and isinstance(client_trail[-1], dict):
        latest_remark = str(client_trail[-1].get("remarks") or "")[:500]
    role_title_map = {
        "DRAFT": "Research Scholar",
        "SUBMITTED_TO_SUPERVISOR": "Research Scholar",
        "SUPERVISOR_APPROVED": "Research Supervisor",
        "HOD_APPROVED": "Head of Department",
        "DEPUTY_DEAN_APPROVED": "Deputy Dean Research",
        "VERIFIED": "Research Supervisor" if target_type == "DAILY" else ("Deputy Dean Research" if norm_group(target_bu) == "FLABS" and "dean" not in roles else "Dean"),
        "RETURNED_TO_SCHOLAR": return_role_title,
    }
    if next_status != "DRAFT" and (not existing or next_status != prev_status):
        server_trail.append({
            "roleTitle": role_title_map.get(next_status, "Portal User"),
            "actor": current_user["name"],
            "action": f"Updated status to {next_status}",
            "remarks": latest_remark or ("Submitted for review" if next_status == "SUBMITTED_TO_SUPERVISOR" else "Approved"),
            "transition": f"{prev_status} → {next_status}",
            "at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        })
    incoming_rd["auditTrail"] = server_trail

    sql = f"""
        INSERT INTO public.monthly_reports
            (id, report_type, scholar_id, scholar_name, register_number, supervisor_id, supervisor_name,
             department, business_unit, group_name, month_year, period, status, report_data,
             submitted_at, verified_at, updated_at)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,{submitted_ts},{verified_ts},NOW())
        ON CONFLICT (id) DO UPDATE SET
            month_year = EXCLUDED.month_year,
            period = EXCLUDED.period,
            status = EXCLUDED.status,
            report_data = EXCLUDED.report_data,
            submitted_at = COALESCE(EXCLUDED.submitted_at, public.monthly_reports.submitted_at),
            verified_at = COALESCE(EXCLUDED.verified_at, public.monthly_reports.verified_at),
            updated_at = NOW()
        RETURNING *
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                sql,
                (
                    rid, eff_type, eff_scholar_id, eff_scholar_name, eff_reg_no,
                    req.supervisor_id, eff_sup_name, eff_dept, eff_bu,
                    req.group_name, req.month_year, req.period, next_status, Json(incoming_rd),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


# =====================================================================
# SCHOLAR STATUS & SUPERVISOR SCHOLAR CRUD
# =====================================================================
@app.post("/api/scholar-status")
def update_scholar_status(
    req: ScholarStatusReq,
    current_user: dict = Depends(require_roles("supervisor", "hod", "deputy_dean", "dean", "super_admin")),
):
    is_admin = "super_admin" in user_role_names(current_user)
    with get_conn() as conn:
        with conn.cursor() as cur:
            if req.register_number:
                cur.execute(
                    "SELECT * FROM public.scholar_current_status WHERE UPPER(register_number) = UPPER(%s) LIMIT 1",
                    (req.register_number,),
                )
            else:
                cur.execute(
                    "SELECT * FROM public.scholar_current_status WHERE LOWER(scholar_name) = LOWER(%s) LIMIT 1",
                    (req.scholar_name,),
                )
            row = cur.fetchone()
            # Determine authoritative scholar scope from DB if record exists.
            t_bu = (row["business_unit"] if row else req.business_unit) or ""
            t_dept = (row["department"] if row else req.department) or ""
            t_sup = (row["supervisor_name"] if row else req.supervisor_name) or ""
            if not is_admin:
                allowed = any(
                    _can_review_report_as_role(current_user, rn, t_bu, t_dept, t_sup)
                    for rn in ("supervisor", "hod", "deputy_dean", "dean")
                )
                if not allowed:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Access denied: you are not authorized to update this scholar's status.",
                    )
            if row:
                cur.execute(
                    "UPDATE public.scholar_current_status SET current_status = %s WHERE id = %s",
                    (req.current_status, row["id"]),
                )
            else:
                cur.execute(
                    """
                    INSERT INTO public.scholar_current_status
                        (business_unit, department, scholar_name, register_number, supervisor_name, current_status)
                    VALUES (%s,%s,%s,%s,%s,%s)
                    """,
                    (req.business_unit, req.department, req.scholar_name, req.register_number, req.supervisor_name, req.current_status),
                )
            conn.commit()
    return {"status": "ok", "current_status": req.current_status}


@app.post("/api/supervisor/scholars")
def sup_create_scholar(
    req: SupScholarReq,
    current_user: dict = Depends(require_roles("supervisor", "super_admin")),
):
    is_admin = "super_admin" in user_role_names(current_user)
    enforce_group_access(current_user, req.business_unit, {"supervisor"})
    if not is_admin and not same_person(req.supervisor_name, current_user.get("name")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you can only add scholars assigned to yourself.",
        )
    eff_sup_name = req.supervisor_name if is_admin else current_user["name"]
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, scholar_name, supervisor_name,
                     year_of_enrollment, category, status)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Ongoing') RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year_of_enrollment or 2026,
                    req.register_number, req.scholar_name, eff_sup_name,
                    req.year_of_enrollment or 2026, req.category or "Full-time",
                ),
            )
            row = dict(cur.fetchone())
            cur.execute(
                """
                INSERT INTO public.scholar_current_status
                    (business_unit, department, scholar_name, register_number, supervisor_name, current_status)
                VALUES (%s,%s,%s,%s,%s,%s)
                """,
                (
                    req.business_unit, req.department, req.scholar_name,
                    req.register_number, eff_sup_name, req.current_status or "Ongoing",
                ),
            )
            conn.commit()
            return row


@app.put("/api/supervisor/scholars/{scholar_id}")
def sup_update_scholar(
    scholar_id: str,
    req: SupScholarReq,
    current_user: dict = Depends(require_roles("supervisor", "super_admin")),
):
    scholar_uuid = parse_uuid(scholar_id, "scholar ID")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT scholar_name, register_number, supervisor_name, business_unit FROM public.research_scholars WHERE id = %s",
                (scholar_uuid,),
            )
            old = cur.fetchone()
            if not old:
                raise HTTPException(status_code=404, detail="Scholar not found")

            if "super_admin" not in user_role_names(current_user) and not same_person(
                old["supervisor_name"], current_user.get("name")
            ):
                raise HTTPException(status_code=403, detail="You can only edit scholars assigned to you.")

            old_name, old_reg, old_bu, old_sup = old["scholar_name"], old["register_number"], (old["business_unit"] or ""), (old["supervisor_name"] or "")
            cur.execute(
                """
                UPDATE public.research_scholars
                SET scholar_name=%s, register_number=%s, department=%s, category=%s, year_of_enrollment=%s, year=%s
                WHERE id=%s RETURNING *
                """,
                (
                    req.scholar_name, req.register_number, req.department,
                    req.category, req.year_of_enrollment, req.year_of_enrollment, scholar_uuid,
                ),
            )
            updated = dict(cur.fetchone())

            try:
                cur.execute(
                    "UPDATE public.portal_users SET full_name=%s, register_number=%s, department=%s, updated_at=NOW() WHERE scholar_record_id=%s",
                    (req.scholar_name, req.register_number, req.department, scholar_uuid),
                )
            except pg_errors.UniqueViolation:
                conn.rollback()
                raise HTTPException(status_code=409, detail="Register number is already assigned to another user.")

            if old_reg:
                cur.execute(
                    "UPDATE public.scholar_current_status SET scholar_name=%s, register_number=%s, department=%s, current_status=%s WHERE UPPER(register_number)=UPPER(%s) AND COALESCE(business_unit,'')=%s",
                    (req.scholar_name, req.register_number, req.department, req.current_status, old_reg, old_bu),
                )
                cur.execute(
                    "UPDATE public.monthly_reports SET scholar_name=%s, register_number=%s, department=%s WHERE UPPER(register_number)=UPPER(%s) AND COALESCE(business_unit,'')=%s",
                    (req.scholar_name, req.register_number, req.department, old_reg, old_bu),
                )
            else:
                cur.execute(
                    "UPDATE public.scholar_current_status SET scholar_name=%s, register_number=%s, department=%s, current_status=%s WHERE LOWER(scholar_name)=LOWER(%s) AND COALESCE(business_unit,'')=%s AND LOWER(COALESCE(supervisor_name,''))=LOWER(%s)",
                    (req.scholar_name, req.register_number, req.department, req.current_status, old_name, old_bu, old_sup),
                )
                cur.execute(
                    "UPDATE public.monthly_reports SET scholar_name=%s, register_number=%s, department=%s WHERE LOWER(scholar_name)=LOWER(%s) AND COALESCE(business_unit,'')=%s AND LOWER(COALESCE(supervisor_name,''))=LOWER(%s)",
                    (req.scholar_name, req.register_number, req.department, old_name, old_bu, old_sup),
                )
            conn.commit()
            return updated


@app.delete("/api/supervisor/scholars/{scholar_id}")
def sup_delete_scholar(
    scholar_id: str,
    current_user: dict = Depends(require_roles("supervisor", "super_admin")),
):
    scholar_uuid = parse_uuid(scholar_id, "scholar ID")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT scholar_name, register_number, supervisor_name, business_unit FROM public.research_scholars WHERE id = %s",
                (scholar_uuid,),
            )
            old = cur.fetchone()
            if not old:
                raise HTTPException(status_code=404, detail="Scholar not found")

            if "super_admin" not in user_role_names(current_user) and not same_person(
                old["supervisor_name"], current_user.get("name")
            ):
                raise HTTPException(status_code=403, detail="You can only delete scholars assigned to you.")

            old_bu, old_sup = (old["business_unit"] or ""), (old["supervisor_name"] or "")
            cur.execute("DELETE FROM public.portal_users WHERE scholar_record_id = %s", (scholar_uuid,))
            if old["register_number"]:
                cur.execute(
                    "DELETE FROM public.scholar_current_status WHERE UPPER(register_number) = UPPER(%s) AND COALESCE(business_unit,'') = %s",
                    (old["register_number"], old_bu),
                )
            else:
                cur.execute(
                    "DELETE FROM public.scholar_current_status WHERE LOWER(scholar_name) = LOWER(%s) AND COALESCE(business_unit,'') = %s AND LOWER(COALESCE(supervisor_name,'')) = LOWER(%s)",
                    (old["scholar_name"], old_bu, old_sup),
                )
            cur.execute("DELETE FROM public.research_scholars WHERE id = %s", (scholar_uuid,))
            conn.commit()
    return {"status": "deleted"}


# =====================================================================
# R&D COORDINATOR DATA UPLOAD ENDPOINTS (DEDUPLICATED & PROTECTED)
# =====================================================================
@app.post("/api/data/publications")
def create_publication(
    req: PublicationReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.publications
                    (business_unit, department, year, paper_title, author, publication_date, indexing_type,
                     quartile, impact_factor, doi, publication_link, publisher, issn, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.paper_title, req.author,
                    req.publication_date, req.indexing_type, req.quartile, req.impact_factor,
                    req.doi, req.publication_link, req.publisher, req.issn, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


@app.post("/api/data/patents")
def create_patent(
    req: PatentReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.patents
                    (business_unit, department, year, patent_title, applicant_name, inventors, patent_category,
                     patent_status, patent_filing_date, patent_published_date, granted_date,
                     status_of_commercialization, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.patent_title, req.applicant_name,
                    req.inventors, req.patent_category, req.patent_status, req.patent_filing_date,
                    req.patent_published_date, req.granted_date, req.status_of_commercialization,
                    req.proof_link, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


@app.post("/api/data/funded")
def create_funded(
    req: FundedReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.funded_projects
                    (business_unit, department, year, project_title, principal_investigator, co_investigators,
                     funding_agency, amount, duration, status, scheme, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.project_title,
                    req.principal_investigator, req.co_investigators, req.funding_agency,
                    req.amount, req.duration, req.status, req.scheme, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


@app.post("/api/data/consultancy")
def create_consultancy(
    req: ConsultancyReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    if req.business_unit != "E&T":
        raise HTTPException(status_code=403, detail="Consultancy projects upload is restricted to E&T.")
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                    req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                    req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


@app.post("/api/data/supervisors")
def create_supervisor(
    req: SupervisorReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd,
                     discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                    req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


@app.post("/api/data/scholars")
def create_scholar(
    req: ScholarReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name,
                     programme, supervisor_name, year_of_enrollment, category, research_area, status,
                     proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.register_number,
                    req.application_number, req.scholar_name, req.programme, req.supervisor_name,
                    req.year_of_enrollment, req.category, req.research_area, req.status,
                    req.proof_link, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


@app.post("/api/data/awards")
def create_award(
    req: AwardReq,
    current_user: dict = Depends(require_roles("rd_coordinator", "super_admin")),
):
    enforce_group_access(current_user, req.business_unit, {"rd_coordinator"})
    _validate_raw_data_size(req.raw_data)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name,
                     awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (
                    req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                    req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data),
                ),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row


# =====================================================================
# SUPER ADMIN USER MANAGEMENT (STRICTLY super_admin ONLY)
# =====================================================================
@app.get("/api/admin/users")
def admin_list_users(current_user: dict = Depends(require_roles("super_admin"))):
    users = query_all(f"SELECT {SAFE_USER_COLS} FROM public.portal_users ORDER BY full_name ASC")
    roles = query_all("SELECT * FROM public.portal_user_roles")
    by_uid: Dict[str, List[dict]] = {}
    for r in roles:
        by_uid.setdefault(str(r["user_id"]), []).append(r)
    for u in users:
        u["roles"] = by_uid.get(str(u["id"]), [])
    return users


@app.post("/api/admin/users")
def admin_create_user(
    req: AdminUserReq,
    current_user: dict = Depends(require_roles("super_admin")),
):
    if not req.roles:
        raise HTTPException(status_code=400, detail="At least one role is required.")
    is_sch_only = len(req.roles) == 1 and req.roles[0] == "scholar"
    emp_id = None if is_sch_only else req.employee_or_reg
    reg_no = req.employee_or_reg if is_sch_only else None
    sch_rec_id = req.scholar_record_id
    initial_password = (req.password or "").strip() or "123456"
    if len(initial_password) < 6:
        raise HTTPException(status_code=400, detail="Initial password must be at least 6 characters.")
    pwd_hash = hash_password(initial_password)

    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                if "scholar" in req.roles and req.supervisor_name and not sch_rec_id:
                    cur.execute(
                        """
                        INSERT INTO public.research_scholars
                            (business_unit, department, year, register_number, scholar_name,
                             supervisor_name, year_of_enrollment, category, status)
                        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Ongoing') RETURNING id
                        """,
                        (
                            "FLABS" if req.institution_group == "ALL" else req.institution_group,
                            req.department or "", req.scholar_year or 2026, reg_no,
                            req.full_name, req.supervisor_name, req.scholar_year or 2026,
                            req.scholar_mode or "Full-time",
                        ),
                    )
                    sch_rec_id = cur.fetchone()["id"]

                cur.execute(
                    """
                    INSERT INTO public.portal_users
                        (user_code, full_name, email, employee_id, register_number, institution_group,
                         department, scholar_record_id, password_hash, must_change_password, is_active)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,true,%s) RETURNING id
                    """,
                    (
                        f"U_{int(time.time()*1000)}", req.full_name,
                        req.email.lower() if req.email else None, emp_id, reg_no,
                        req.institution_group, req.department, sch_rec_id, pwd_hash, req.is_active,
                    ),
                )
                uid = cur.fetchone()["id"]
                for idx, r in enumerate(req.roles):
                    cur.execute(
                        """
                        INSERT INTO public.portal_user_roles (user_id, role, institution_group, department, is_primary)
                        VALUES (%s,%s,%s,%s,%s)
                        """,
                        (uid, r, req.institution_group, req.department or "", idx == 0),
                    )
                conn.commit()
        return {"status": "created", "id": str(uid)}
    except pg_errors.UniqueViolation:
        raise HTTPException(status_code=409, detail="A user with that email or register number already exists.")


@app.put("/api/admin/users/{user_id}")
def admin_update_user(
    user_id: str,
    req: AdminUserReq,
    current_user: dict = Depends(require_roles("super_admin")),
):
    uid = parse_uuid(user_id, "user ID")
    if not req.roles:
        raise HTTPException(status_code=400, detail="At least one role is required.")
    is_sch_only = len(req.roles) == 1 and req.roles[0] == "scholar"
    emp_id = None if is_sch_only else req.employee_or_reg
    reg_no = req.employee_or_reg if is_sch_only else None
    sch_rec_id = req.scholar_record_id

    if req.password and len(req.password.strip()) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")

    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT id FROM public.portal_users WHERE id = %s", (uid,))
                if not cur.fetchone():
                    raise HTTPException(status_code=404, detail="User not found.")

                if "scholar" in req.roles and req.supervisor_name:
                    if sch_rec_id:
                        cur.execute(
                            """
                            UPDATE public.research_scholars
                            SET business_unit=%s, department=%s, register_number=%s, scholar_name=%s,
                                supervisor_name=%s, category=%s
                            WHERE id=%s
                            """,
                            (
                                "FLABS" if req.institution_group == "ALL" else req.institution_group,
                                req.department or "", reg_no, req.full_name, req.supervisor_name,
                                req.scholar_mode or "Full-time", sch_rec_id,
                            ),
                        )
                    else:
                        cur.execute(
                            """
                            INSERT INTO public.research_scholars
                                (business_unit, department, year, register_number, scholar_name,
                                 supervisor_name, year_of_enrollment, category, status)
                            VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Ongoing') RETURNING id
                            """,
                            (
                                "FLABS" if req.institution_group == "ALL" else req.institution_group,
                                req.department or "", req.scholar_year or 2026, reg_no,
                                req.full_name, req.supervisor_name, req.scholar_year or 2026,
                                req.scholar_mode or "Full-time",
                            ),
                        )
                        sch_rec_id = cur.fetchone()["id"]

                cur.execute(
                    """
                    UPDATE public.portal_users
                    SET full_name=%s, email=%s, employee_id=%s, register_number=%s,
                        institution_group=%s, department=%s,
                        scholar_record_id=COALESCE(%s, scholar_record_id),
                        is_active=%s, updated_at=NOW()
                    WHERE id=%s
                    """,
                    (
                        req.full_name, req.email.lower() if req.email else None, emp_id, reg_no,
                        req.institution_group, req.department, sch_rec_id, req.is_active, uid,
                    ),
                )
                if req.password and req.password.strip():
                    cur.execute(
                        "UPDATE public.portal_users SET password_hash=%s, must_change_password=true, token_version=token_version+1 WHERE id=%s",
                        (hash_password(req.password.strip()), uid),
                    )
                elif not req.is_active:
                    cur.execute(
                        "UPDATE public.portal_users SET token_version=token_version+1 WHERE id=%s",
                        (uid,),
                    )
                cur.execute("DELETE FROM public.portal_user_roles WHERE user_id = %s", (uid,))
                for idx, r in enumerate(req.roles):
                    cur.execute(
                        """
                        INSERT INTO public.portal_user_roles (user_id, role, institution_group, department, is_primary)
                        VALUES (%s,%s,%s,%s,%s)
                        """,
                        (uid, r, req.institution_group, req.department or "", idx == 0),
                    )
                conn.commit()
        return {"status": "updated", "id": uid}
    except pg_errors.UniqueViolation:
        raise HTTPException(status_code=409, detail="A user with that email or register number already exists.")


@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(
    user_id: str,
    current_user: dict = Depends(require_roles("super_admin")),
):
    uid = parse_uuid(user_id, "user ID")
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM public.portal_users WHERE id = %s RETURNING id", (uid,))
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="User not found.")
            conn.commit()
    return {"status": "deleted"}
