# SRM R&D Portal

Research & Development Dashboard for SRM Group of Institutions (SRMIST Ramapuram, Easwari Engineering College, and SRM Dental College), built with **React + Material UI**, **Python + FastAPI**, and **PostgreSQL**.

## Tech Stack

- **Frontend:** React.js, Material UI (MUI), Vite (`Frontend/`)
- **Backend:** Python, FastAPI, Uvicorn (`Backend/app/`)
- **Database:** PostgreSQL (`srm_rd_portal`, schema in `Backend/schema_postgres.sql`)
- **Auth & Session:** Local token/session storage (`localStorage`) + PostgreSQL

## Project Structure

```text
RD-Dashboard/
├── Backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── db.py
│   │   └── main.py
│   └── schema_postgres.sql
├── Frontend/
│   ├── public/
│   ├── src/
│   ├── index.html
│   └── package.json
├── .env
└── README.md
```

## Prerequisites

- Python 3.10+
- Node.js 18+
- PostgreSQL (running locally with database `srm_rd_portal`)

## Running Locally

Open **two terminals** in `d:\RD-Dashboard`:

### 1. Start the Backend (FastAPI)

```powershell
uvicorn Backend.app.main:app --host 0.0.0.0 --port 8000 --reload
```

- Backend API: `http://localhost:8000`

### 2. Start the Frontend (React + MUI)

```powershell
cd Frontend
npm install
npm run dev -- --port 5173
```

- Frontend App: `http://localhost:5173`
