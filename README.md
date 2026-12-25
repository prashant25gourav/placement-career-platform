# RNSIT Placement & Career Intelligence Platform

A full-stack placement management and workflow automation platform built for the **RNS Institute of Technology (RNSIT)** Software Automation Internship final-round assignment (**Problem Statement 3**). It combines verified student academic records, multi-resume version control, company & drive management, deterministic eligibility and tier policy checks, duplicate application blocking, PDF resume parsing & skill-gap analysis, conflict-free interview slot scheduling, campus skill radar analytics, and downloadable CSV/PDF reports.

---

## Live Deployment

> *Pending deployment — update with live URLs once deployed.*

| Service | URL |
| :--- | :--- |
| **Frontend Portal (React + Vite)** | *`<TBD — Vercel / Azure Container Apps URL>`* |
| **Backend REST API (Flask + Gunicorn)** | *`<TBD — Render / Azure Container Apps URL>`* |
| **Demo Video (2–3 min walkthrough)** | *`<TBD — Drive / YouTube Unlisted URL>`* |

---

## Application Screenshots

> *Add fresh screenshots of the live RNSIT platform into `docs/diagrams/` after deployment.*

- `docs/diagrams/login.png` — Institutional Sign-In & Evaluation Demo Accounts
- `docs/diagrams/student-dashboard.png` — Student Overview, Readiness Score & Interview Slots
- `docs/diagrams/student-jobs-hub.png` — 3-Tab Jobs Hub, Eligibility Reasons & Skill Match Ring
- `docs/diagrams/student-resume-vault.png` — Multi-Resume Vault, Verification & Outdated Snapshots
- `docs/diagrams/admin-dashboard.png` — Analytics Hub, Skill Gap Radar & Live Audit Feed
- `docs/diagrams/admin-verifications.png` — 3-Tab Anti-Fraud Verification Queue

---

## Architecture & Technology Stack Justification

```text
React 19 + Vite + Tailwind CSS 4 (Nginx Alpine)
        │  HTTPS / REST + JWT Bearer Auth (CORS_ORIGINS enforced)
        ▼
Flask REST API (Gunicorn WSGI) + backend/services/
        ├── eligibility.py      (4-gate eligibility + Placement Tier Policy)
        ├── duplicate_check.py  (USN / Email / Drive duplicate guard)
        ├── resume_parser.py    (PDF text extraction + skill-gap analyzer)
        ├── resume_generator.py (standardized RNSIT PDF resume generator)
        ├── slot_allocator.py   (deterministic round-robin scheduler + end_time guard)
        ├── skill_radar.py      (campus demand vs. verified supply gap radar)
        └── notifications.py    (MySQL targeted & broadcast notifications)
        │
        ├────────────────────────────────────┐
        ▼                                    ▼
MySQL 8.0 (`placement_platform`)     MongoDB Atlas (`placement_platform`)
• 12 normalized tables               • Canonical audit & automation event logs
• Reporting view & CGPA triggers     • GridFS PDF resumes, proofs & offer letters
```

| Layer | Technology | Why It Fits |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS 4, Recharts, Lucide React | Fast build/HMR cycle, clean component structure, and deterministic interactive charts for branch placements, hiring volume, funnels, and skill gaps. |
| **Backend** | Python 3.11, Flask, Gunicorn, PyJWT, Werkzeug | Lightweight REST API ideal for modular, auditable automation services (`backend/services/`) with role-based JWT auth (`student` / `admin`) and PBKDF2 password hashing. |
| **Relational DB** | MySQL 8.0 (`placement_platform`) | Enforces ACID integrity across students, drives, verified resumes, verification requests, direct offers, eligibility snapshots, applications, and interview schedules via FKs, `CHECK` constraints, `UNIQUE` keys, views, and triggers. |
| **Document / File Store** | MongoDB Atlas + GridFS (`placement_platform`) | Stores schema-flexible automation/audit event logs powering the Admin Live Audit Feed and durable binary PDF uploads (resumes, marksheets, offer letters, reports) with automatic local fallback. |
| **Document Automation** | `pypdf`, `reportlab` | 100% deterministic, zero-external-API PDF parsing (skill extraction), standardized RNSIT resume generation, and formatted landscape PDF analytics exports. |
| **Deployment** | Docker, Nginx Alpine, Gunicorn | Reproducible multi-stage container builds bound to `0.0.0.0:${PORT:-5000}` for Render or Azure Container Apps. |

---

## Six Deterministic Automation & Intelligence Engines

| # | Engine / Module | Deterministic Behavior |
| :-: | :--- | :--- |
| **1** | **Automated Eligibility & Tier Policy Engine** ([eligibility.py](backend/services/eligibility.py)) | Evaluates 4 gates for every student × drive: (a) Verified `CGPA >= Min_CGPA`, (b) Verified `Active_Backlogs <= Max_Backlogs`, (c) `Branch` in `Allowed_Branches`, and (d) **Placement Tier & One-Offer Policy** (`Standard < 6 LPA`, `Dream 6–12 LPA`, `Super Dream > 12 LPA` — holding an approved offer at Tier `T` blocks Full-Time drives `<= T` and allows strictly higher tiers; Internships never block Full-Time drives). Syncs `DRIVE_ELIGIBILITY` and logs `ELIGIBILITY_RECOMPUTED`. |
| **2** | **Duplicate Application Detection** ([duplicate_check.py](backend/services/duplicate_check.py)) | Blocks repeated applications per drive across `Student_ID`, `USN`, and `Email` (reinforced by MySQL `UNIQUE(Student_ID, Internship_ID)`). Returns HTTP `409` and logs `DUPLICATE_BLOCKED` to MongoDB Atlas. |
| **3** | **Resume Parser & Skill-Gap Analyzer** ([resume_parser.py](backend/services/resume_parser.py)) | Extracts text from uploaded PDFs via `pypdf`, detects normalized skills with an alias-aware word-boundary dictionary, computes `match_score = round((matched / required) * 100, 2)`, returns matched/missing skills, and logs `RESUME_PARSED`. Companion [resume_generator.py](backend/services/resume_generator.py) generates standardized RNSIT PDF resumes via `reportlab`. |
| **4** | **Round-Robin Interview Slot Allocator** ([slot_allocator.py](backend/services/slot_allocator.py)) | Sorts shortlisted candidates deterministically by `(Resume_Match_Score DESC, CGPA DESC, Student_ID ASC)` and assigns non-overlapping panel slots respecting optional `end_time`. Reports `unallocated_overflow` when capacity is exceeded, prevents both panel and student cross-drive overlaps, notifies students, and logs `SLOTS_ALLOCATED`. |
| **5** | **Campus Skill Demand vs. Supply Gap Radar** ([skill_radar.py](backend/services/skill_radar.py)) | Compares skill frequency across open drives (`demand_pct`) vs. distinct verified student resume coverage (`supply_pct`) and ranks campus training priorities by `gap_score = demand_pct - supply_pct`. |
| **6** | **Live Audit Feed & Notification Pipeline** ([mongo_config.py](backend/mongo_config.py), [notifications.py](backend/services/notifications.py)) | Logs structured events (`ELIGIBILITY_RECOMPUTED`, `DUPLICATE_BLOCKED`, `TIER_POLICY_BLOCKED`, `ACADEMIC_VERIFIED`, `RESUME_PARSED`, `RESUME_VERIFIED`, `SLOTS_ALLOCATED`, `OFFER_APPROVED`, `BROADCAST_SENT`) to MongoDB Atlas and inserts targeted MySQL alerts into `NOTIFICATION`. |

### Anti-Fraud Verification Gates
- **Locked Academics:** `PUT /students/<id>` strictly rejects direct edits to `CGPA`, `Active_Backlogs`, and `Highest_Offer_Tier` (`403`). Students submit an `ACADEMIC_VERIFICATION_REQUEST` with a marksheet PDF proof; only TPO approval mutates verified records and re-syncs eligibility across all drives.
- **Verified Resume Gate:** Newly uploaded resumes enter as `Pending`. `POST /apply` blocks unverified resumes with `403` (`RESUME_NOT_VERIFIED`). Only `Verified` resumes (admin-approved uploads or system-generated standardized RNSIT PDFs) can be attached to applications.
- **Auto-Outdated Snapshot Detection:** Every resume stores `Snapshot_CGPA` and `Snapshot_Backlogs` at upload time. Whenever a student's verified academics later change, prior resumes are automatically flagged `Outdated Academics`.
- **Direct / Off-Campus Offer Verification:** Student-submitted off-campus offers require offer letter PDF upload and TPO approval before upgrading `Highest_Offer_Tier` and enforcing tier policy.

---

## Evaluation Demo Credentials

After running `database/sample_data.sql`:

| Role | Email | Password | Seed Notes |
| :--- | :--- | :--- | :--- |
| **Student** | `rahul.sharma@rnsit.ac.in` | `password123` | `1RN22CS001`, CSE, `8.50` CGPA, `0` backlogs, Unplaced (1 Verified + 1 Pending resume) |
| **Student (Tier Demo)** | `ananya.singh@rnsit.ac.in` | `password123` | `1RN22IS002`, ISE, `8.90` CGPA, holds approved **Standard** offer (`4.50 LPA`) |
| **Coordinator / Admin** | `ramesh.kumar@rnsit.ac.in` | `admin123` | Full access to Verification Queue, Drives, Allocator, Analytics, Radar & Audit Feed |

---

## Local Setup & Database Seeding

### Prerequisites
- Python 3.11+
- Node.js 20+
- MySQL 8.0 (local service or cloud instance)
- MongoDB (local service or MongoDB Atlas URI; backend degrades gracefully if offline)

### 1. Environment Variables
```powershell
Copy-Item .env.example .env
# Edit .env and set DB_PASSWORD, ADMIN_PASSWORD, AUTH_SECRET (32+ chars),
# CORS_ORIGINS, and MONGO_URI
```

### 2. Initialize Database & Seed PDFs
```powershell
# Creates `placement_platform`, applies schema.sql (12 tables, view, 2 triggers),
# and loads sample_data.sql
python database/azure_setup_db.py

# Generates valid 1-page placeholder PDFs in uploads/ for all seeded resumes,
# marksheet proofs, and offer letters (idempotent; uploads/ is gitignored)
python database/generate_seed_pdfs.py
```

*(If upgrading an older baseline database manually instead of using `azure_setup_db.py`, run `database/migrations/001_option3_upgrade.sql` followed by `database/002_verification_and_intelligence.sql`.)*

### 3. Run Backend (Terminal 1)
```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
cd backend
python app.py
# API listens on http://127.0.0.1:5000 (health check: GET /health)
```

### 4. Run Frontend (Terminal 2)
```powershell
cd frontend
npm install
# Optional local override (defaults to http://localhost:5000):
# Set VITE_API_BASE_URL=http://localhost:5000 in frontend/.env.local
npm run dev
# Portal opens at http://localhost:5173
```

### 5. Run End-to-End Automated Verification (8 Critical Flows)
With Flask running against MySQL + MongoDB:
```powershell
python backend/scripts/e2e_verify.py
```
Covers: (1) Auth & RBAC, (2) Anti-Fraud Academic Gate, (3) Multi-Resume Vault & PDF Generator, (4) Eligibility, Tier Policy & Duplicate Blocker, (5) Direct Offer Tier Upgrade, (6) Interview Slot Allocator with `end_time` overflow guard, (7) Analytics, Skill Radar, Funnel & CSV/PDF Exports, and (8) Audit Feed & Broadcasts.

*(To reset local data back to the clean seeded state afterwards, re-drop/re-run `python database/azure_setup_db.py` or run `database/reset_db.sql`.)*

---

## Production Docker Deployment (Render / Azure Container Apps)

### Backend Container
```bash
docker build -t placement-platform-backend:latest .
docker run -p 5000:5000 \
  -e DB_HOST=<mysql-host> -e DB_USER=<user> -e DB_PASSWORD=<pass> -e DB_NAME=placement_platform \
  -e MONGO_URI=<mongodb-atlas-uri> -e MONGO_DB_NAME=placement_platform \
  -e AUTH_SECRET=<32-char-secret> -e ADMIN_PASSWORD=<admin-pass> \
  -e CORS_ORIGINS=https://<your-frontend-domain> \
  placement-platform-backend:latest
```
Uses `gunicorn --bind 0.0.0.0:${PORT:-5000} --workers 2 --threads 1 --timeout 60 app:app`.

### Frontend Container
```bash
docker build -t placement-platform-frontend:latest \
  --build-arg VITE_API_BASE_URL=https://<your-backend-domain> \
  ./frontend
docker run -p 8080:80 placement-platform-frontend:latest
```

---

## Project Structure

```text
placement-career-platform/
├── backend/
│   ├── app.py                        # 66 Flask REST endpoints + CORS_ORIGINS env config
│   ├── auth.py                       # JWT creation & @jwt_required / @admin_required
│   ├── db_config.py                  # MySQL connector with TLS & reconnect
│   ├── mongo_config.py               # MongoDB Atlas audit logger & GridFS helpers
│   ├── scripts/
│   │   └── e2e_verify.py             # Automated 8-flow live E2E verification suite
│   └── services/
│       ├── eligibility.py            # 4-gate eligibility & Placement Tier policy
│       ├── duplicate_check.py        # Strict USN / Email / Drive duplicate guard
│       ├── resume_parser.py          # PDF text extraction & skill-gap analyzer
│       ├── resume_generator.py       # Standardized RNSIT PDF resume generator
│       ├── slot_allocator.py         # Round-robin allocator + end_time overflow guard
│       ├── skill_radar.py            # Campus skill demand vs. supply gap radar
│       └── notifications.py          # MySQL notification helper
├── database/
│   ├── schema.sql                    # Complete 12-table MySQL schema, view & triggers
│   ├── sample_data.sql               # RNSIT seed dataset
│   ├── azure_setup_db.py             # Quote-aware automated schema & seed loader
│   ├── generate_seed_pdfs.py         # Idempotent placeholder PDF generator for seed data
│   ├── 002_verification_and_intelligence.sql
│   ├── reset_db.sql
│   └── migrations/
│       └── 001_option3_upgrade.sql
├── docs/
│   ├── diagrams/                     # Ready for live deployment screenshots
│   └── planning/                     # Master spec, architecture, plan & UI system
├── frontend/
│   ├── src/
│   │   ├── api.js                    # Env-driven API client + JWT & blob downloader
│   │   ├── components/Layout.jsx     # Fixed institutional sidebar, topbar & bell
│   │   └── pages/
│   │       ├── Common/Login.jsx
│   │       ├── Student/              # Dashboard, JobsHub, ResumeVault, Profile, Reports
│   │       └── Admin/                # Analytics, Verifications, Drives, Allocator, etc.
│   ├── Dockerfile                    # Multi-stage Node 20 -> Nginx Alpine build
│   ├── nginx.conf                    # SPA fallback & security headers
│   └── .env.production               # VITE_API_BASE_URL production placeholder
├── Dockerfile                        # Production Python 3.11 Slim + Gunicorn image
├── requirements.txt                  # Python dependencies
└── .env.example                      # Environment variable template
```

---

## Author

Individual submission by **Prashant Gourav** for the **RNSIT Software Automation Internship** final-round assignment (Problem Statement 3: Student Placement & Career Intelligence Platform).
