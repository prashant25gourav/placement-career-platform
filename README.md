# Student Placement & Career Intelligence Platform

A full-stack placement management and workflow automation platform built for the **RNS Institute of Technology (RNSIT)** Software Automation Internship assignment (Option 3). It streamlines student academic records, company registration, recruitment drives, automated eligibility evaluation, duplicate application blocking, PDF resume skill-gap analysis, deterministic interview slot allocation, and placement analytics with CSV/PDF exports.

---

## Tech Stack & Justification

| Layer | Technology | Why It Fits |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS 4, Recharts, React Router | Fast dev/build cycle, modular component architecture, and built-in charting for placement analytics. |
| **Backend** | Python 3.11, Flask, Gunicorn, PyJWT, Werkzeug, pypdf, ReportLab | Lightweight REST API ideal for clean, testable automation services (`backend/services/`), PDF parsing, and downloadable PDF/CSV reports. |
| **Relational DB** | MySQL 8.0 (`placement_platform`) | Enforces ACID integrity across students, companies, drives, eligibility snapshots, applications, and interview schedules via foreign keys, `CHECK` constraints, `UNIQUE` keys, views, and triggers. |
| **NoSQL / Files** | MongoDB Atlas + GridFS (`placement_platform`) | Stores flexible automation/audit event logs (blocked duplicates, eligibility runs, resume analyses, slot allocations) and durable PDF resumes/reports. |
| **Deployment** | Docker, Nginx Alpine, Azure Container Apps | Reproducible multi-stage containers ready for cloud deployment. |

---

## Core Modules

1. **Student Profiles & Academic Records:** `USN`, branch (`Dept`), semester, `CGPA`, `Active_Backlogs`, skills, and profile updates.
2. **Resume Upload & Management:** PDF upload stored in MongoDB GridFS with automatic text & skill extraction.
3. **Company Registration & Job/Drive Postings:** Register companies and create/update recruitment drives with explicit eligibility rules (`Min_CGPA`, `Max_Backlogs`, `Allowed_Branches`, `Required_Skills`).
4. **Placement Eligibility Management:** Automatic Eligible/Ineligible calculation with human-readable reasons per student × drive.
5. **Recruitment Drive & Application Management:** Track applications through the 4-stage pipeline (`Applied` → `Interview` → `Selected` / `Rejected`).
6. **Assessment & Interview Scheduling:** Automated non-overlapping slot allocation across panels and rounds (`Assessment`, `Technical`, `HR`).
7. **Internship & Placement Tracking:** Unified tracking for internships and full-time roles alongside PDF report submissions.
8. **Placement Analytics & Exports:** Summary KPIs, status/branch/company breakdowns, automation audit feed, and downloadable **CSV / PDF** reports.

---

## Mandatory Automation Services (`backend/services/`)

| Module | Purpose | Audit / Persistence |
| :--- | :--- | :--- |
| `eligibility.py` | Evaluates every student against a drive's `Min_CGPA`, `Max_Backlogs`, and `Allowed_Branches` whenever a drive is created/updated (or a student profile changes). Blocks ineligible applications on the backend. | Saves per-student results + explicit failure reasons to MySQL `DRIVE_ELIGIBILITY` and logs runs to MongoDB Atlas. |
| `duplicate_check.py` | Blocks duplicate applications for the same student + drive by checking `Student_ID`, `USN`, and `Email` (plus MySQL `UNIQUE(Student_ID, Internship_ID)` safety net). | Logs every blocked duplicate attempt to MongoDB Atlas `activity_logs`. |
| `resume_parser.py` | Parses uploaded PDF resumes using `pypdf`, extracts normalized technical skills, and compares against a drive's `Required_Skills` to compute match percentage and missing skills. | Saves parsed skills to `STUDENT.Parsed_Skills`, match metadata to `APPLICATION`, and logs analyses to MongoDB Atlas. |
| `slot_allocator.py` | Deterministically assigns shortlisted/applied students to non-overlapping interview slots using round-robin panel assignment while checking both panel and student time conflicts. | Saves schedule to MySQL `INTERVIEW_SLOT` and logs batch allocation to MongoDB Atlas. |

---

## System Architecture

```text
React + Vite Frontend (Nginx Alpine)
        │  HTTPS / REST + JWT Bearer Auth
        ▼
Flask REST API (Gunicorn) + backend/services/
        ├── eligibility.py      (automated criteria evaluation)
        ├── duplicate_check.py  (USN/email/drive duplicate guard)
        ├── resume_parser.py    (PDF text + skill-gap analysis)
        └── slot_allocator.py   (deterministic interview scheduler)
        │
        ├──────────────────────────────┐
        ▼                              ▼
MySQL 8.0 (`placement_platform`)   MongoDB Atlas (`placement_platform`)
• Relational core tables           • Audit & automation event logs
• Views & CGPA/backlog triggers    • GridFS PDF resumes & reports
```

---

## Project Structure

```text
placement-career-platform/
├── backend/
│   ├── app.py                      # Flask REST API routes & response helpers
│   ├── auth.py                     # JWT creation (role, user_id, email, usn) & decorators
│   ├── db_config.py                # MySQL connection helper & auto-reconnect
│   ├── mongo_config.py             # MongoDB Atlas client, GridFS, & automation logging
│   └── services/                   # Dedicated Option 3 automation modules
│       ├── __init__.py
│       ├── eligibility.py
│       ├── duplicate_check.py
│       ├── resume_parser.py
│       └── slot_allocator.py
├── database/
│   ├── schema.sql                  # Full MySQL DDL (tables, constraints, view, triggers)
│   ├── sample_data.sql             # Seed students, companies, drives, applications
│   ├── reset_db.sql                # Clean truncate & re-seed script
│   ├── azure_setup_db.py           # Automated MySQL schema & seed loader
│   └── migrations/
│       └── 001_option3_upgrade.sql # Incremental migration from 6-table baseline
├── frontend/                       # React + Vite + Tailwind CSS 4 UI
├── Dockerfile                      # Production backend container (Python 3.11 Slim)
├── requirements.txt                # Backend Python dependencies
└── .env.example                    # Environment variable template
```

---

## Local Setup

### Prerequisites
- Python 3.11+
- Node.js 20+
- MySQL 8.0 (local or Azure Flexible Server)
- MongoDB Atlas URI (or local MongoDB; backend degrades gracefully if unavailable)

### 1. Configure Environment
```bash
cp .env.example .env
# Edit .env with your MySQL credentials, MONGO_URI, ADMIN_PASSWORD, and AUTH_SECRET
```

### 2. Initialize Database
```bash
# Option A: Fresh install via mysql CLI
mysql -u root -p < database/schema.sql
mysql -u root -p < database/sample_data.sql

# Option B: Automated Python setup (works with local & Azure MySQL)
python database/azure_setup_db.py

# Option C: Upgrading an existing 6-table baseline database
mysql -u root -p < database/migrations/001_option3_upgrade.sql
mysql -u root -p < database/002_verification_and_intelligence.sql

# Generate local 1-page placeholder PDFs for seeded resumes, marksheets & offers
# (uploads/ is gitignored; re-running skips existing files)
python database/generate_seed_pdfs.py
```

### 3. Run Backend
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd backend
python -m flask --app app run --port 5000
```

Demo seed credentials (after loading `database/sample_data.sql`):
- **Student:** `rahul.sharma@rnsit.ac.in` / `password123` (or any seeded student)
- **Admin / Faculty:** `ramesh.kumar@rnsit.ac.in` / `admin123`

### 4. Run Frontend
```bash
cd frontend
npm install
# Create frontend/.env.local with:
# VITE_API_URL=http://127.0.0.1:5000
npm run dev
```

### 5. Docker Build
```bash
docker build -t placement-platform-backend:local .
docker build -t placement-platform-frontend:local ./frontend
```

---

## Author

Individual submission for the **RNSIT Software Automation Internship** final-round assignment (Option 3: Student Placement & Career Intelligence Platform).
