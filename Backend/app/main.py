import os
import time
import jwt
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from psycopg2.extras import Json
from .db import query_all, query_one, execute, get_conn

JWT_SECRET = os.getenv("JWT_SECRET", "srm-rd-portal-local-secret-2026")
JWT_ALG = "HS256"

app = FastAPI(title="SRM R&D Portal API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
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

def make_token(payload: dict) -> str:
    data = dict(payload)
    data["exp"] = datetime.now(timezone.utc) + timedelta(hours=24)
    return jwt.encode(data, JWT_SECRET, algorithm=JWT_ALG)

class LoginReq(BaseModel):
    identifier: str
    password: str
    selected_group: Optional[str] = None

class SwitchRoleReq(BaseModel):
    user_id: str
    target_role: str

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

class AdminUserReq(BaseModel):
    full_name: str
    email: Optional[str] = None
    employee_or_reg: Optional[str] = None
    institution_group: str
    department: Optional[str] = None
    roles: List[str]
    is_active: bool = True
    supervisor_name: Optional[str] = None
    scholar_mode: Optional[str] = "Full-time"
    scholar_year: Optional[int] = 2026
    scholar_record_id: Optional[str] = None

@app.get("/api/health")
def health():
    row = query_one("SELECT COUNT(*) AS cnt FROM public.portal_users")
    return {"status": "ok", "database": "postgresql", "portal_users": row["cnt"] if row else 0}

@app.post("/api/auth/login")
def login(req: LoginReq):
    ident = req.identifier.strip()
    if not ident or not req.password:
        raise HTTPException(status_code=400, detail="Please enter your email ID and password.")

    user = query_one(
        """
        SELECT * FROM public.portal_users
        WHERE is_active = true AND (LOWER(email) = LOWER(%s) OR UPPER(register_number) = UPPER(%s))
        LIMIT 1
        """,
        (ident, ident),
    )
    if not user:
        raise HTTPException(status_code=401, detail=f'No active account found for "{ident}".')

    expected_pwd = user.get("password_hash") or "123456"
    if req.password != expected_pwd:
        raise HTTPException(status_code=401, detail="Invalid password. Please check your credentials.")

    roles = query_all("SELECT * FROM public.portal_user_roles WHERE user_id = %s ORDER BY is_primary DESC", (user["id"],))
    is_global = any(r["role"] in ("chairman", "super_admin") for r in roles) or user["institution_group"] == "ALL"

    if not is_global and req.selected_group:
        norm_g = "B.Arch" if req.selected_group == "SEAD" else req.selected_group
        matches = (user["institution_group"] in (norm_g, req.selected_group)) or any(
            r["institution_group"] in (norm_g, req.selected_group) for r in roles
        )
        if not matches:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied: this account belongs to {user['institution_group']}, not {req.selected_group}.",
            )

    primary = next((r for r in roles if r["is_primary"]), roles[0] if roles else {"role": "supervisor", "institution_group": user["institution_group"], "department": user["department"]})
    active_role = primary["role"]
    active_group = primary["institution_group"] or user["institution_group"] or "ALL"
    if active_group == "SEAD":
        active_group = "B.Arch"

    user_obj = {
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
                "group": "B.Arch" if r["institution_group"] == "SEAD" else r["institution_group"],
                "department": r["department"] or None,
            }
            for r in roles
        ],
        "group": active_group,
        "department": primary["department"] or user["department"],
        "scope": scope_for_role(active_role),
        "supervisorRecordId": str(user["supervisor_record_id"]) if user.get("supervisor_record_id") else None,
        "scholarRecordId": str(user["scholar_record_id"]) if user.get("scholar_record_id") else None,
    }
    token = make_token({"sub": user_obj["id"], "role": active_role})
    return {"token": token, "user": user_obj}

@app.get("/api/dashboard/all")
def dashboard_all():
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

@app.get("/api/reports")
def list_reports():
    return query_all("SELECT * FROM public.monthly_reports ORDER BY updated_at DESC")

class ScholarStatusReq(BaseModel):
    register_number: Optional[str] = None
    scholar_name: str
    supervisor_name: Optional[str] = None
    department: Optional[str] = None
    business_unit: Optional[str] = None
    current_status: str

@app.post("/api/scholar-status")
def update_scholar_status(req: ScholarStatusReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            if req.register_number:
                cur.execute("SELECT id FROM public.scholar_current_status WHERE UPPER(register_number) = UPPER(%s) LIMIT 1", (req.register_number,))
            else:
                cur.execute("SELECT id FROM public.scholar_current_status WHERE LOWER(scholar_name) = LOWER(%s) LIMIT 1", (req.scholar_name,))
            row = cur.fetchone()
            if row:
                cur.execute("UPDATE public.scholar_current_status SET current_status = %s WHERE id = %s", (req.current_status, row["id"]))
            else:
                cur.execute(
                    "INSERT INTO public.scholar_current_status (business_unit, department, scholar_name, register_number, supervisor_name, current_status) VALUES (%s,%s,%s,%s,%s,%s)",
                    (req.business_unit, req.department, req.scholar_name, req.register_number, req.supervisor_name, req.current_status),
                )
            conn.commit()
    return {"status": "ok", "current_status": req.current_status}

class SupScholarReq(BaseModel):
    scholar_name: str
    register_number: Optional[str] = None
    department: str
    business_unit: str
    supervisor_name: str
    category: Optional[str] = "Full-time"
    year_of_enrollment: Optional[int] = 2026
    current_status: Optional[str] = "Ongoing"

@app.post("/api/supervisor/scholars")
def sup_create_scholar(req: SupScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, scholar_name, supervisor_name, year_of_enrollment, category, status)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Ongoing') RETURNING *
                """,
                (req.business_unit, req.department, req.year_of_enrollment or 2026, req.register_number,
                 req.scholar_name, req.supervisor_name, req.year_of_enrollment or 2026, req.category or "Full-time"),
            )
            row = dict(cur.fetchone())
            cur.execute(
                "INSERT INTO public.scholar_current_status (business_unit, department, scholar_name, register_number, supervisor_name, current_status) VALUES (%s,%s,%s,%s,%s,%s)",
                (req.business_unit, req.department, req.scholar_name, req.register_number, req.supervisor_name, req.current_status or "Ongoing"),
            )
            conn.commit()
            return row

@app.put("/api/supervisor/scholars/{scholar_id}")
def sup_update_scholar(scholar_id: str, req: SupScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT scholar_name, register_number FROM public.research_scholars WHERE id = %s", (scholar_id,))
            old = cur.fetchone()
            if not old:
                raise HTTPException(status_code=404, detail="Scholar not found")
            old_name, old_reg = old["scholar_name"], old["register_number"]

            cur.execute(
                """
                UPDATE public.research_scholars
                SET scholar_name=%s, register_number=%s, department=%s, category=%s, year_of_enrollment=%s, year=%s
                WHERE id=%s RETURNING *
                """,
                (req.scholar_name, req.register_number, req.department, req.category, req.year_of_enrollment, req.year_of_enrollment, scholar_id),
            )
            updated = dict(cur.fetchone())

            # Propagate to portal_users
            cur.execute(
                "UPDATE public.portal_users SET full_name=%s, register_number=%s, department=%s, updated_at=NOW() WHERE scholar_record_id=%s",
                (req.scholar_name, req.register_number, req.department, scholar_id),
            )
            # Propagate to scholar_current_status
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
            # Propagate to monthly_reports
            cur.execute(
                "UPDATE public.monthly_reports SET scholar_name=%s, register_number=%s, department=%s WHERE LOWER(scholar_name)=LOWER(%s)",
                (req.scholar_name, req.register_number, req.department, old_name),
            )
            conn.commit()
            return updated

@app.delete("/api/supervisor/scholars/{scholar_id}")
def sup_delete_scholar(scholar_id: str):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT scholar_name, register_number FROM public.research_scholars WHERE id = %s", (scholar_id,))
            old = cur.fetchone()
            if old:
                cur.execute("DELETE FROM public.portal_users WHERE scholar_record_id = %s", (scholar_id,))
                if old["register_number"]:
                    cur.execute("DELETE FROM public.scholar_current_status WHERE UPPER(register_number) = UPPER(%s)", (old["register_number"],))
                else:
                    cur.execute("DELETE FROM public.scholar_current_status WHERE LOWER(scholar_name) = LOWER(%s)", (old["scholar_name"],))
                cur.execute("DELETE FROM public.research_scholars WHERE id = %s", (scholar_id,))
            conn.commit()
    return {"status": "deleted"}

@app.post("/api/reports")
def upsert_report(req: ReportReq):
    rid = req.id or f"rpt_{int(time.time() * 1000)}"
    sql = """
        INSERT INTO public.monthly_reports
            (id, report_type, scholar_id, scholar_name, register_number, supervisor_id, supervisor_name,
             department, business_unit, group_name, month_year, period, status, report_data, updated_at)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,NOW())
        ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            report_data = EXCLUDED.report_data,
            updated_at = NOW()
        RETURNING *
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, (
                rid, req.report_type, req.scholar_id, req.scholar_name, req.register_number,
                req.supervisor_id, req.supervisor_name, req.department, req.business_unit,
                req.group_name, req.month_year, req.period, req.status, Json(req.report_data)
            ))
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/supervisors")
def create_supervisor(req: SupervisorReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd, discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                 req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/scholars")
def create_scholar(req: ScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name, programme,
                     supervisor_name, year_of_enrollment, category, research_area, status, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.register_number, req.application_number,
                 req.scholar_name, req.programme, req.supervisor_name, req.year_of_enrollment,
                 req.category, req.research_area, req.status, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/awards")
def create_award(req: AwardReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name, awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                 req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/patents")
def create_patent(req: PatentReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.patents
                    (business_unit, department, year, patent_title, applicant_name, inventors, patent_category, patent_status,
                     patent_filing_date, patent_published_date, granted_date, status_of_commercialization, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.patent_title, req.applicant_name, req.inventors,
                 req.patent_category, req.patent_status, req.patent_filing_date, req.patent_published_date,
                 req.granted_date, req.status_of_commercialization, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/supervisors")
def create_supervisor(req: SupervisorReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd, discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                 req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/scholars")
def create_scholar(req: ScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name, programme,
                     supervisor_name, year_of_enrollment, category, research_area, status, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.register_number, req.application_number,
                 req.scholar_name, req.programme, req.supervisor_name, req.year_of_enrollment,
                 req.category, req.research_area, req.status, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/awards")
def create_award(req: AwardReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name, awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                 req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/funded")
def create_funded(req: FundedReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.funded_projects
                    (business_unit, department, year, project_title, principal_investigator, co_investigators,
                     funding_agency, amount, duration, status, scheme, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.principal_investigator,
                 req.co_investigators, req.funding_agency, req.amount, req.duration, req.status, req.scheme, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/supervisors")
def create_supervisor(req: SupervisorReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd, discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                 req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/scholars")
def create_scholar(req: ScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name, programme,
                     supervisor_name, year_of_enrollment, category, research_area, status, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.register_number, req.application_number,
                 req.scholar_name, req.programme, req.supervisor_name, req.year_of_enrollment,
                 req.category, req.research_area, req.status, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/awards")
def create_award(req: AwardReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name, awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                 req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

@app.get("/api/admin/users")
def admin_list_users():
    users = query_all("SELECT * FROM public.portal_users ORDER BY full_name ASC")
    roles = query_all("SELECT * FROM public.portal_user_roles")
    by_uid: Dict[str, List[dict]] = {}
    for r in roles:
        by_uid.setdefault(str(r["user_id"]), []).append(r)
    for u in users:
        u["roles"] = by_uid.get(str(u["id"]), [])
    return users

@app.post("/api/admin/users")
def admin_create_user(req: AdminUserReq):
    if not req.roles:
        raise HTTPException(status_code=400, detail="At least one role is required.")
    is_sch_only = len(req.roles) == 1 and req.roles[0] == "scholar"
    emp_id = None if is_sch_only else req.employee_or_reg
    reg_no = req.employee_or_reg if is_sch_only else None
    sch_rec_id = req.scholar_record_id

    with get_conn() as conn:
        with conn.cursor() as cur:
            if "scholar" in req.roles and req.supervisor_name and not sch_rec_id:
                cur.execute(
                    """
                    INSERT INTO public.research_scholars
                        (business_unit, department, year, register_number, scholar_name, supervisor_name, year_of_enrollment, category, status)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Ongoing') RETURNING id
                    """,
                    ("FLABS" if req.institution_group == "ALL" else req.institution_group, req.department or "", req.scholar_year or 2026, reg_no, req.full_name, req.supervisor_name, req.scholar_year or 2026, req.scholar_mode or "Full-time"),
                )
                sch_rec_id = cur.fetchone()["id"]

            cur.execute(
                """
                INSERT INTO public.portal_users
                    (user_code, full_name, email, employee_id, register_number, institution_group, department, scholar_record_id, is_active)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id
                """,
                (f"U_{int(time.time()*1000)}", req.full_name, req.email.lower() if req.email else None, emp_id, reg_no, req.institution_group, req.department, sch_rec_id, req.is_active),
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

@app.put("/api/admin/users/{user_id}")
def admin_update_user(user_id: str, req: AdminUserReq):
    if not req.roles:
        raise HTTPException(status_code=400, detail="At least one role is required.")
    is_sch_only = len(req.roles) == 1 and req.roles[0] == "scholar"
    emp_id = None if is_sch_only else req.employee_or_reg
    reg_no = req.employee_or_reg if is_sch_only else None
    sch_rec_id = req.scholar_record_id

    with get_conn() as conn:
        with conn.cursor() as cur:
            if "scholar" in req.roles and req.supervisor_name:
                if sch_rec_id:
                    cur.execute(
                        "UPDATE public.research_scholars SET business_unit=%s, department=%s, register_number=%s, scholar_name=%s, supervisor_name=%s, category=%s WHERE id=%s",
                        ("FLABS" if req.institution_group == "ALL" else req.institution_group, req.department or "", reg_no, req.full_name, req.supervisor_name, req.scholar_mode or "Full-time", sch_rec_id),
                    )
                else:
                    cur.execute(
                        "INSERT INTO public.research_scholars (business_unit, department, year, register_number, scholar_name, supervisor_name, year_of_enrollment, category, status) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'Ongoing') RETURNING id",
                        ("FLABS" if req.institution_group == "ALL" else req.institution_group, req.department or "", req.scholar_year or 2026, reg_no, req.full_name, req.supervisor_name, req.scholar_year or 2026, req.scholar_mode or "Full-time"),
                    )
                    sch_rec_id = cur.fetchone()["id"]

            cur.execute(
                "UPDATE public.portal_users SET full_name=%s, email=%s, employee_id=%s, register_number=%s, institution_group=%s, department=%s, scholar_record_id=COALESCE(%s, scholar_record_id), is_active=%s, updated_at=NOW() WHERE id=%s",
                (req.full_name, req.email.lower() if req.email else None, emp_id, reg_no, req.institution_group, req.department, sch_rec_id, req.is_active, user_id),
            )
            cur.execute("DELETE FROM public.portal_user_roles WHERE user_id = %s", (user_id,))
            for idx, r in enumerate(req.roles):
                cur.execute(
                    "INSERT INTO public.portal_user_roles (user_id, role, institution_group, department, is_primary) VALUES (%s,%s,%s,%s,%s)",
                    (user_id, r, req.institution_group, req.department or "", idx == 0),
                )
            conn.commit()
    return {"status": "updated", "id": user_id}

@app.delete("/api/admin/users/{user_id}")
def admin_delete_user(user_id: str):
    execute("DELETE FROM public.portal_users WHERE id = %s", (user_id,))
    return {"status": "deleted"}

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

@app.post("/api/data/publications")
def create_publication(req: PublicationReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.publications
                    (business_unit, department, year, paper_title, author, publication_date, indexing_type, quartile, impact_factor, doi, publication_link, publisher, issn, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.paper_title, req.author, req.publication_date,
                 req.indexing_type, req.quartile, req.impact_factor, req.doi, req.publication_link, req.publisher, req.issn, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/supervisors")
def create_supervisor(req: SupervisorReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd, discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                 req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/scholars")
def create_scholar(req: ScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name, programme,
                     supervisor_name, year_of_enrollment, category, research_area, status, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.register_number, req.application_number,
                 req.scholar_name, req.programme, req.supervisor_name, req.year_of_enrollment,
                 req.category, req.research_area, req.status, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/awards")
def create_award(req: AwardReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name, awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                 req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/patents")
def create_patent(req: PatentReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.patents
                    (business_unit, department, year, patent_title, applicant_name, inventors, patent_category, patent_status,
                     patent_filing_date, patent_published_date, granted_date, status_of_commercialization, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.patent_title, req.applicant_name, req.inventors,
                 req.patent_category, req.patent_status, req.patent_filing_date, req.patent_published_date,
                 req.granted_date, req.status_of_commercialization, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/supervisors")
def create_supervisor(req: SupervisorReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd, discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                 req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/scholars")
def create_scholar(req: ScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name, programme,
                     supervisor_name, year_of_enrollment, category, research_area, status, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.register_number, req.application_number,
                 req.scholar_name, req.programme, req.supervisor_name, req.year_of_enrollment,
                 req.category, req.research_area, req.status, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/awards")
def create_award(req: AwardReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name, awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                 req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/funded")
def create_funded(req: FundedReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.funded_projects
                    (business_unit, department, year, project_title, principal_investigator, co_investigators,
                     funding_agency, amount, duration, status, scheme, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.principal_investigator,
                 req.co_investigators, req.funding_agency, req.amount, req.duration, req.status, req.scheme, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/supervisors")
def create_supervisor(req: SupervisorReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_supervisors
                    (business_unit, department, year, employee_id, supervisor_name, year_of_phd, discipline, research_area, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.employee_id, req.supervisor_name,
                 req.year_of_phd, req.discipline, req.research_area, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/scholars")
def create_scholar(req: ScholarReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_scholars
                    (business_unit, department, year, register_number, application_number, scholar_name, programme,
                     supervisor_name, year_of_enrollment, category, research_area, status, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.register_number, req.application_number,
                 req.scholar_name, req.programme, req.supervisor_name, req.year_of_enrollment,
                 req.category, req.research_area, req.status, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/awards")
def create_award(req: AwardReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.research_awards
                    (business_unit, department, year, award_id, faculty_name, award_name, awarding_org, award_category, proof_link, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.award_id, req.faculty_name,
                 req.award_name, req.awarding_org, req.award_category, req.proof_link, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row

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

@app.post("/api/data/consultancy")
def create_consultancy(req: ConsultancyReq):
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.consultancy_projects
                    (business_unit, department, year, project_title, faculty_name, faculty_designation,
                     faculty_erp_id, client_name, funding_agency, amount, start_date, end_date, status, raw_data)
                VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *
                """,
                (req.business_unit, req.department, req.year, req.project_title, req.faculty_name,
                 req.faculty_designation, req.faculty_erp_id, req.client_name, req.funding_agency,
                 req.amount, req.start_date, req.end_date, req.status, Json(req.raw_data)),
            )
            row = dict(cur.fetchone())
            conn.commit()
            return row
