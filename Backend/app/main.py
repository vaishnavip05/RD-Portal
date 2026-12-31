import os
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg2 import errors as pg_errors
from psycopg2.extras import Json
from pydantic import BaseModel

from .db import get_conn, query_all, query_one

# Fail closed if JWT_SECRET is missing — never use a hardcoded fallback secret.
JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET environment variable is required. Set it in .env.")
JWT_ALG = "HS256"
JWT_EXPIRE_HOURS = int(os.getenv("JWT_EXPIRE_HOURS", "24"))

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if origin.strip()
]

ph = PasswordHasher()
bearer_scheme = HTTPBearer(auto_error=False)

# Explicit safe user column list — NEVER select or return password_hash in API responses.
SAFE_USER_COLS = (
    "id, auth_user_id, user_code, full_name, email, employee_id, register_number, "
    "institution_group, department, supervisor_record_id, scholar_record_id, "
    "must_change_password, is_active, created_at, updated_at"
)

app = FastAPI(title="SRM R&D Portal API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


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


def make_token(payload: dict) -> str:
    data = dict(payload)
    data["exp"] = datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRE_HOURS)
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
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALG])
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
    identifier: str
    password: str
    selected_group: Optional[str] = None


class ChangePasswordReq(BaseModel):
    current_password: str
    new_password: str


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


class AdminUserReq(BaseModel):
    full_name: str
    email: Optional[str] = None
    employee_or_reg: Optional[str] = None
    institution_group: str
    department: Optional[str] = None
    roles: List[str]
    is_active: bool = True
    password: Optional[str] = None
    supervisor_name: Optional[str] = None
    scholar_mode: Optional[str] = "Full-time"
    scholar_year: Optional[int] = 2026
    scholar_record_id: Optional[str] = None


class PublicationReq(BaseModel):
    business_unit: str
    department: str
    year: int
    paper_title: str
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
    business_unit: str
    department: str
    year: int
    patent_title: str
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
    business_unit: str
    department: str
    year: int
    project_title: str
    principal_investigator: Optional[str] = None
    co_investigators: Optional[str] = None
    funding_agency: Optional[str] = None
    amount: Optional[str] = None
    duration: Optional[str] = None
    status: Optional[str] = "Submitted"
    scheme: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class ConsultancyReq(BaseModel):
    business_unit: str
    department: str
    year: int
    project_title: str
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
    business_unit: str
    department: str
    year: int
    employee_id: str
    supervisor_name: str
    year_of_phd: Optional[str] = None
    discipline: Optional[str] = None
    research_area: Optional[str] = None
    proof_link: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class ScholarReq(BaseModel):
    business_unit: str
    department: str
    year: int
    register_number: str
    application_number: Optional[str] = None
    scholar_name: str
    programme: Optional[str] = "Ph.D"
    supervisor_name: Optional[str] = None
    year_of_enrollment: Optional[int] = 2026
    category: Optional[str] = "Full-time"
    research_area: Optional[str] = None
    status: Optional[str] = "Ongoing"
    proof_link: Optional[str] = None
    raw_data: Dict[str, Any] = {}


class AwardReq(BaseModel):
    business_unit: str
    department: str
    year: int
    award_id: Optional[str] = None
    faculty_name: str
    award_name: str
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


@app.post("/api/auth/login")
def login(req: LoginReq):
    ident = req.identifier.strip()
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
        raise HTTPException(status_code=401, detail=f'No active account found for "{ident}".')

    ok, needs_rehash = verify_password(user.get("password_hash"), req.password)
    if not ok:
        raise HTTPException(status_code=401, detail="Invalid password. Please check your credentials.")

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
    token = make_token({"sub": user_obj["id"], "role": user_obj["role"]})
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
                SET password_hash = %s, must_change_password = false, updated_at = NOW()
                WHERE id = %s
                """,
                (new_hash, current_user["id"]),
            )
            conn.commit()
    return {"status": "ok", "message": "Password updated successfully."}


# =====================================================================
# DASHBOARD (AUTHENTICATED)
# =====================================================================
@app.get("/api/dashboard/all")
def dashboard_all(current_user: dict = Depends(get_current_user)):
    return {
        "publications": query_all("SELECT * FROM public.publications"),
        "patents": query_all("SELECT * FROM public.patents"),
        "funded_projects": query_all("SELECT * FROM public.funded_projects"),
        "consultancy_projects": query_all("SELECT * FROM public.consultancy_projects"),
        "research_supervisors": query_all("SELECT * FROM public.research_supervisors"),
        "research_scholars": query_all("SELECT * FROM public.research_scholars"),
        "scholar_current_status": query_all("SELECT * FROM public.scholar_current_status"),
        "research_awards": query_all("SELECT * FROM public.research_awards"),
        "faculty_counts": query_all("SELECT * FROM public.faculty_counts"),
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


@app.post("/api/reports")
def upsert_report(req: ReportReq, current_user: dict = Depends(get_current_user)):
    roles = user_role_names(current_user)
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
    # Daily reports only require Supervisor verification (skips HOD / Deputy Dean / Dean).
    if next_status == "VERIFIED" and (req.report_type or "MONTHLY").upper() == "DAILY":
        allowed_for_status = {"supervisor", "super_admin"}
    # Temporary rule: until FLABS Dean is appointed, FLABS Deputy Dean performs final verification for Monthly reports.
    elif next_status == "VERIFIED" and norm_group(req.business_unit) == "FLABS" and "FLABS" in user_groups_for_role(current_user, "deputy_dean"):
        allowed_for_status = allowed_for_status | {"deputy_dean"}
    if not allowed_for_status or not (roles & allowed_for_status):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"You are not permitted to set report status to '{next_status}'.",
        )

    rid = req.id or f"rpt_{int(time.time() * 1000)}"
    submitted_ts = "NOW()" if next_status == "SUBMITTED_TO_SUPERVISOR" else "NULL"
    verified_ts = "NOW()" if next_status == "VERIFIED" else "NULL"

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
                    rid, req.report_type, req.scholar_id, req.scholar_name, req.register_number,
                    req.supervisor_id, req.supervisor_name, req.department, req.business_unit,
                    req.group_name, req.month_year, req.period, next_status, Json(req.report_data),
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
    with get_conn() as conn:
        with conn.cursor() as cur:
            if req.register_number:
                cur.execute(
                    "SELECT id FROM public.scholar_current_status WHERE UPPER(register_number) = UPPER(%s) LIMIT 1",
                    (req.register_number,),
                )
            else:
                cur.execute(
                    "SELECT id FROM public.scholar_current_status WHERE LOWER(scholar_name) = LOWER(%s) LIMIT 1",
                    (req.scholar_name,),
                )
            row = cur.fetchone()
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
    enforce_group_access(current_user, req.business_unit, {"supervisor"})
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
                    req.register_number, req.scholar_name, req.supervisor_name,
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
                    req.register_number, req.supervisor_name, req.current_status or "Ongoing",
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

            old_name, old_reg = old["scholar_name"], old["register_number"]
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
                    "UPDATE public.scholar_current_status SET scholar_name=%s, register_number=%s, department=%s, current_status=%s WHERE UPPER(register_number)=UPPER(%s)",
                    (req.scholar_name, req.register_number, req.department, req.current_status, old_reg),
                )
            else:
                cur.execute(
                    "UPDATE public.scholar_current_status SET scholar_name=%s, register_number=%s, department=%s, current_status=%s WHERE LOWER(scholar_name)=LOWER(%s)",
                    (req.scholar_name, req.register_number, req.department, req.current_status, old_name),
                )

            cur.execute(
                "UPDATE public.monthly_reports SET scholar_name=%s, register_number=%s, department=%s WHERE LOWER(scholar_name)=LOWER(%s)",
                (req.scholar_name, req.register_number, req.department, old_name),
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
                "SELECT scholar_name, register_number, supervisor_name FROM public.research_scholars WHERE id = %s",
                (scholar_uuid,),
            )
            old = cur.fetchone()
            if not old:
                raise HTTPException(status_code=404, detail="Scholar not found")

            if "super_admin" not in user_role_names(current_user) and not same_person(
                old["supervisor_name"], current_user.get("name")
            ):
                raise HTTPException(status_code=403, detail="You can only delete scholars assigned to you.")

            cur.execute("DELETE FROM public.portal_users WHERE scholar_record_id = %s", (scholar_uuid,))
            if old["register_number"]:
                cur.execute(
                    "DELETE FROM public.scholar_current_status WHERE UPPER(register_number) = UPPER(%s)",
                    (old["register_number"],),
                )
            else:
                cur.execute(
                    "DELETE FROM public.scholar_current_status WHERE LOWER(scholar_name) = LOWER(%s)",
                    (old["scholar_name"],),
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
                        "UPDATE public.portal_users SET password_hash=%s, must_change_password=true WHERE id=%s",
                        (hash_password(req.password.strip()), uid),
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
