# SRM R&D Portal

Research & Development Dashboard for SRM Group of Institutions (SRMIST Ramapuram, Easwari Engineering College, and SRM Dental College), built with **React + Material UI**, **Python + FastAPI**, and **PostgreSQL**.

## Tech Stack

- **Frontend:** React.js, Material UI (MUI), Vite (`Frontend/`)
- **Backend:** Python, FastAPI, Uvicorn, Argon2id (`argon2-cffi`), PyJWT (`Backend/app/`)
- **Database:** PostgreSQL (`srm_rd_portal`, schema in `Backend/schema_postgres.sql`)
- **Auth & Security:** Official email-only login, Argon2id password hashing, Bearer JWT with `token_version` revocation, RBAC + group/department scope enforcement, sliding-window rate limiting, and HTTP security headers middleware

## Project Structure

```text
RD-Dashboard/
├── Backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── db.py
│   │   └── main.py
│   ├── requirements.txt
│   └── schema_postgres.sql
├── Frontend/
│   ├── public/
│   ├── src/
│   ├── index.html
│   └── package.json
├── .env.example
└── README.md
```

## Prerequisites

- Python 3.10+
- Node.js 18+
- PostgreSQL (running locally with database `srm_rd_portal`)

## Environment Setup

Copy `.env.example` to `.env` in the repo root and set a strong `JWT_SECRET` (at least 32 bytes):

```powershell
Copy-Item .env.example .env
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Key environment variables:
- `DATABASE_URL` — PostgreSQL connection string (default: `postgresql://postgres:postgres@localhost:5432/srm_rd_portal`)
- `JWT_SECRET` — **required** signing key (backend fails closed on startup if missing)
- `CORS_ORIGINS` — comma-separated allowed frontend origins
- `ENV` — `development` or `production` (disables `/docs`, `/redoc`, and `/openapi.json` in production)
- `TRUST_PROXY_HEADERS` — set to `true` only behind a trusted reverse proxy (e.g., Render)

For the frontend, optionally set `VITE_API_BASE_URL` in `Frontend/.env` when deploying (defaults to `http://localhost:8000`).

## Running Locally

Open **two terminals** in `d:\RD-Dashboard`:

### 1. Start the Backend (FastAPI)

```powershell
pip install -r Backend/requirements.txt
uvicorn Backend.app.main:app --host 0.0.0.0 --port 8000 --reload
```

- Backend API: `http://localhost:8000`
- Health Check: `http://localhost:8000/api/health`

### 2. Start the Frontend (React + MUI)

```powershell
cd Frontend
npm install
npm run dev -- --port 5173
```

- Frontend App: `http://localhost:5173`

## Deployment Notes (Render)

- **Backend start command:** `uvicorn Backend.app.main:app --host 0.0.0.0 --port $PORT`
- **Build command:** `pip install -r Backend/requirements.txt`
- Set `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `ENV=production`, and `TRUST_PROXY_HEADERS=true`.
- Set `VITE_API_BASE_URL` in your frontend host to the deployed backend URL.
