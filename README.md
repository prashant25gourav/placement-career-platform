# RNSIT Placement & Career Intelligence Platform

A full-stack placement management and workflow automation platform built for the **RNS Institute of Technology (RNSIT)** Software Automation Internship final-round assignment (**Problem Statement 3**). It combines verified student academic records, multi-resume version control, company and drive management, deterministic eligibility and tier policy checks, Two-Tier Admin RBAC, duplicate application blocking, PDF resume parsing and skill-gap analysis, conflict-free interview slot scheduling, campus skill radar analytics, and downloadable CSV/PDF reports.

---

## Live Deployment

> *Pending deployment: update with live URLs once deployed.*

| Service | URL |
| :--- | :--- |
| **Frontend Portal (React + Vite)** | *`<TBD - Azure Container Apps HTTPS URL>`* |
| **Backend REST API (Flask + Gunicorn)** | *`<TBD - Azure Container Apps HTTPS URL>`* |
| **Deployment Guide** | [DEPLOYMENT.md](DEPLOYMENT.md) (GHCR + Microsoft Azure for Students) |

---

## Application Screenshots

> *Add fresh screenshots of the live RNSIT platform into `docs/diagrams/` after deployment.*

- `docs/diagrams/login.png`: Institutional Sign-In & Student Registration
- `docs/diagrams/student-dashboard.png`: Student Overview, Readiness Score & Interview Slots
- `docs/diagrams/student-jobs-hub.png`: 3-Tab Jobs Hub, Eligibility Reasons & Skill Match Ring
- `docs/diagrams/student-resume-vault.png`: Multi-Resume Vault, Verification & Outdated Snapshots
- `docs/diagrams/admin-dashboard.png`: Placement Analytics, Skill Gap Radar & Live Audit Feed
- `docs/diagrams/admin-verifications.png`: 3-Tab Anti-Fraud Verification Queue & Override Controls

---

## Architecture & Technology Stack Justification

```text
React 19 + Vite + Tailwind CSS 4 (Nginx Alpine / Static Host)
        |  HTTPS / REST + JWT Bearer Auth (CORS_ORIGINS enforced)
        v
Flask REST API (Gunicorn WSGI, Pooled MySQL) + backend/services/
        |-- eligibility.py      (4-gate eligibility + Placement Tier Policy)
        |-- duplicate_check.py  (USN / Email / Drive duplicate guard)
        |-- resume_parser.py    (PDF text extraction + skill-gap analyzer)
        |-- resume_generator.py (standardized RNSIT PDF resume generator)
        |-- slot_allocator.py   (deterministic round-robin scheduler + diagnostics)
        |-- skill_radar.py      (campus demand vs. verified supply gap radar)
        +-- notifications.py    (MySQL targeted & broadcast notifications)
        |
        +------------------------------------+
        v                                    v
MySQL 8.0 (`placement_platform`)     MongoDB Atlas (`placement_platform`)
- 12 normalized tables               - Canonical immutable audit & override logs
- Reporting view & CGPA triggers     - GridFS PDF storage (zlib + optional Fernet)
```

| Layer | Technology | Why It Fits |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite, Tailwind CSS 4, Recharts, Lucide React | Fast build/HMR cycle, route-level code splitting, dual Warm Editorial Dark/Light theme, global toast feedback, and interactive charts for branch placements, hiring volume, funnels, and skill gaps. |
| **Backend** | Python 3.11+, Flask, Gunicorn, PyJWT, Werkzeug, Cryptography, Pillow | Lightweight REST API with modular automation services (`backend/services/`), pooled MySQL connections (`MySQLConnectionPool` + optional TLS + thread-local `in_transaction` guards), Two-Tier Admin JWT RBAC, PBKDF2 password hashing, PDF compression/encryption at rest, and safe WebP profile photo normalization. |
| **Relational DB** | MySQL 8.0 (`placement_platform`) | Enforces ACID integrity across students, drives, verified resumes, verification requests, direct offers, eligibility snapshots, applications, and interview schedules via FKs, `CHECK` constraints, `UNIQUE` keys, `FOR UPDATE` locking reads, views, and triggers. |
| **Document / File Store** | MongoDB Atlas + GridFS (`placement_platform`) | Stores schema-flexible immutable automation and override audit events powering the Admin Live Audit Feed plus durable compressed/encrypted PDF uploads and profile photos. File uploads require MongoDB GridFS (returning HTTP `503` when unreachable). |
| **Document Automation** | `pypdf`, `reportlab` | 100% deterministic, zero-external-API PDF integrity verification, skill extraction, standardized RNSIT resume generation, and formatted landscape PDF analytics exports. |
| **Deployment** | GHCR, Docker, Nginx Alpine, Gunicorn, Azure Container Apps | Automated GitHub Actions builds pushed to GHCR and deployed to Azure Container Apps (scale-to-zero friendly for Azure for Students). |

---

## Six Deterministic Automation & Intelligence Engines

| # | Engine / Module | Deterministic Behavior |
| :-: | :--- | :--- |
| **1** | **Automated Eligibility & Tier Policy Engine** ([eligibility.py](backend/services/eligibility.py)) | Evaluates 4 gates for every student x drive: (a) Verified `CGPA >= Min_CGPA`, (b) Verified `Active_Backlogs <= Max_Backlogs`, (c) `Branch` in `Allowed_Branches` (`CSE`, `CY`, `AIML`, `DS`, `ECE`, `EEE`, `MECH`, `CIVIL`, or `ALL`), and (d) **Placement Tier & One-Offer Upgrade Policy**: **Tier 3 (Entry Offer: < Rs 6 LPA)**, **Tier 2 (Standard Offer: Rs 6-12 LPA)**, and **Tier 1 (Premier Offer: > Rs 12 LPA)**. Holding an approved offer at Tier `T` blocks Full-Time drives `<= T` and allows strictly higher tiers. Stipend-based **Internships** are tracked separately and do not block Full-Time tiers. Syncs `DRIVE_ELIGIBILITY` and recalculates `Highest_Offer_Tier` bidirectionally via locking reads on approvals, rejections, and overrides. |
| **2** | **Duplicate Application Detection** ([duplicate_check.py](backend/services/duplicate_check.py)) | Blocks repeated applications per drive across `Student_ID`, `USN`, and `Email` (reinforced by MySQL `UNIQUE(Student_ID, Internship_ID)`). Returns HTTP `409 DUPLICATE_BLOCKED` and logs to MongoDB Atlas. |
| **3** | **Resume Parser & Skill-Gap Analyzer** ([resume_parser.py](backend/services/resume_parser.py)) | Extracts text from uploaded PDFs via `pypdf`, detects normalized skills with an alias-aware word-boundary dictionary, computes `match_score = round((matched / required) * 100, 2)`, returns matched/missing skills, and logs `RESUME_PARSED`. Companion [resume_generator.py](backend/services/resume_generator.py) generates standardized RNSIT PDF resumes via `reportlab`. |
| **4** | **Round-Robin Interview Slot Allocator** ([slot_allocator.py](backend/services/slot_allocator.py)) | Sorts shortlisted candidates (`Interview`, plus optional `Applied`) deterministically by `(Resume_Match_Score DESC, CGPA DESC, Student_ID ASC)` and assigns non-overlapping panel slots respecting optional `end_time`. Prevents both panel and student cross-drive overlaps, reports `eligible_candidates_found`, `skipped_already_scheduled`, `skipped_time_conflict`, and `unallocated_overflow`, notifies students, and logs `SLOTS_ALLOCATED`. |
| **5** | **Campus Skill Demand vs. Supply Gap Radar** ([skill_radar.py](backend/services/skill_radar.py)) | Compares skill frequency across open drives (`demand_pct`) vs. distinct verified student resume coverage (`supply_pct`) and ranks campus training priorities by `gap_score = demand_pct - supply_pct`, with `Top 10` / `All` chart and table views. |
| **6** | **Live Audit Feed & Notification Pipeline** ([mongo_config.py](backend/mongo_config.py), [notifications.py](backend/services/notifications.py)) | Logs immutable events (`ELIGIBILITY_RECOMPUTED`, `DUPLICATE_BLOCKED`, `TIER_POLICY_BLOCKED`, `ACADEMIC_VERIFIED`, `RESUME_PARSED`, `RESUME_VERIFIED`, `SLOTS_ALLOCATED`, `OFFER_APPROVED`, `DECISION_OVERRIDE`, `DRIVE_STATUS_UPDATED`, `BROADCAST_SENT`, `ADMIN_PROVISIONED`, `ADMIN_UPDATED`) to MongoDB Atlas and inserts targeted MySQL alerts into `NOTIFICATION`. |

---

## Two-Tier Admin RBAC, Conflict Locking & Security

- **Two-Tier Admin RBAC:**
  - **`SUPER_ADMIN` (Placement Officer / Head):** Global access to all branches, analytics, exports, drives, and `/admin/admins` (can provision, update branches, and deactivate `COORDINATOR` accounts).
  - **`COORDINATOR` (Department / Drive Coordinator):** Provisioned internally by `SUPER_ADMIN` (public `/register-faculty` returns `403`). Strictly scoped to assigned branches across `/students`, `/admin/verifications/*`, `/applications`, `/applications-view`, `/offers`, `/drives/<id>/eligibility`, `/interviews`, `/reports`, `/analytics/*`, and `/analytics/export`. Deactivated coordinator JWTs are rejected immediately (`401`) via live DB check.
- **Atomic `409 Conflict` Decision Locking:** All approve/reject transitions on academic verification requests, resumes, direct offers, and drive applications execute conditional SQL updates (`WHERE Status = 'Pending'` or non-terminal lock status). Concurrent decisions yield one `200` and one `409 Conflict` payload containing `reviewedBy`, `reviewedAt`, and `currentStatus`.
- **Bidirectional `SUPER_ADMIN` Overrides:** Only `SUPER_ADMIN` can override finalized decisions (`Rejected -> Approved` or `Approved -> Rejected`, and `Selected <-> Rejected`) with **mandatory remarks** (`400` if blank; `COORDINATOR` receives `403 SUPER_ADMIN_REQUIRED`). Uses `SELECT ... FOR UPDATE` locking reads to recalculate `Highest_Offer_Tier` accurately in both directions, re-syncs `DRIVE_ELIGIBILITY` atomically before commit, notifies the student, and writes an immutable `DECISION_OVERRIDE` audit record to MongoDB Atlas.
- **Anti-Fraud Verification Gates:**
  - Direct edits to `CGPA`, `Active_Backlogs`, or `Highest_Offer_Tier` on `PUT /students/<id>` are rejected (`403`).
  - Only `Verified` resumes can be submitted to `POST /apply` (`403 RESUME_NOT_VERIFIED`).
  - Prior resumes are auto-flagged `Outdated` when verified academics change.
  - Identical duplicate `Pending` academic or off-campus offer requests return `409 DUPLICATE_PENDING_REQUEST` (serialized with `SELECT ... FOR UPDATE` on `STUDENT`). Rejected records stay persisted with remarks, reviewer name, and timestamp so resubmitting corrected proof keeps full history.
- **PDF Validation, Compression & Encryption at Rest:**
  - PDF-only uploads enforced uniformly via `%PDF-` magic header + `pypdf` structural parsing on resumes, academic proofs, off-campus offer proofs, and internship reports.
  - Strict size limits: **`5 MB`** for resumes, academic proofs, and offer proofs; **`10 MB`** for internship reports (`413` on overflow).
  - Off-campus offer proofs are stored and served (`Content-Disposition`) with standardized safe filenames: `<USN>_<SanitizedCompany>_OfferProof_<YYYYMMDD>.pdf`.
  - Uploaded PDFs are compressed with `zlib.compress(data, level=6)` and encrypted with `cryptography.fernet.Fernet` when `FILE_ENCRYPTION_KEY` is configured (graceful zlib-only fallback with startup warning in local dev if unset; transparent decrypt/decompress/passthrough on download for legacy raw PDFs).
  - Profile photos (`JPG`/`JPEG`/`PNG`/`WebP`, strict `2 MB` cap) are magic-byte checked, normalized via `Pillow>=10.0.1` (decompression-bomb guard, EXIF stripped, center-cropped to `<= 400x400` WebP), stored in GridFS (or `uploads/photos/` fallback), optionally Fernet-encrypted at rest, and served only through authenticated endpoints with `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-cache`, and `ETag` revalidation.
  - Passwords enforce **`8-128` characters** on registration, admin provisioning, and password changes. Emails are normalized lowercase and USNs uppercase.
  - Authenticated report downloads (`GET /reports/<id>/download`) enforce `@jwt_required()` and branch/ownership checks.
  - `AUTH_SECRET` fails fast on startup if missing, placeholder, or `< 32` chars whenever running outside dev mode (`FLASK_DEBUG=False`). Unexpected `500` errors log the full traceback server-side and return a generic safe message (`"Internal server error. Please try again."`).

---

## Initial Seeding & Local Development

Production builds ship with no demo quick-login shortcuts or hardcoded UI passwords. To populate synthetic sample data for local development or evaluation:

1. Apply `database/schema.sql` (fresh DB) or run migrations `database/migrations/001_option3_upgrade.sql`, `database/002_verification_and_intelligence.sql`, `database/003_rbac_and_tier_standardization.sql`, and `database/004_profile_photos.sql` in sequence when upgrading an existing database.
2. Run `database/sample_data.sql` to insert synthetic RNSIT students, recruiters, recruitment drives (`Internship`, `TIER_3`, `TIER_2`, `TIER_1`), resumes, applications, academic verification requests, direct offers, notifications, and Two-Tier faculty admin accounts (`SUPER_ADMIN` and branch-scoped `COORDINATOR` rows).
3. Run `python database/generate_seed_pdfs.py` to generate valid 1-page local placeholder PDFs matching the `uploads/seed_*.pdf` paths in `sample_data.sql`.
4. For production deployments, supply `SEED_ADMIN_PASSWORD` and `SEED_STUDENT_PASSWORD` (12+ characters each) when seeding, supply `AUTH_SECRET` and `FILE_ENCRYPTION_KEY` via secure environment secrets, and rotate seeded account passwords immediately after initial setup.

---

## Environment Variables

Copy `.env.example` to `.env` for local runs and configure these variables in production:

| Variable | Scope | Notes |
| :--- | :--- | :--- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Backend | MySQL 8.0 connection (`DB_NAME=placement_platform`). |
| `DB_SSL_MODE`, `DB_SSL_CA` | Backend | Optional MySQL TLS mode (`DISABLED`, `REQUIRED`, `VERIFY_CA`, `VERIFY_IDENTITY`) and CA bundle path for Azure Database for MySQL Flexible Server. |
| `DB_POOL_SIZE` | Backend | Per-worker `MySQLConnectionPool` size (default `16`). Use `4-5` per Gunicorn worker on low-connection cloud MySQL tiers. |
| `MONGO_URI`, `MONGO_DB_NAME`, `MONGO_ACTIVITY_COLLECTION` | Backend | MongoDB Atlas URI for immutable audit logs and GridFS file storage (degrades gracefully if offline). |
| `AUTH_SECRET` | Backend | JWT signing secret (**32+ random chars required when `FLASK_DEBUG=False`**; server fails fast if unset or weak). |
| `SEED_ADMIN_PASSWORD`, `SEED_STUDENT_PASSWORD` | Seeding / E2E | Required 12+ character passwords hashed into `FACULTY` and `STUDENT` rows by `database/azure_setup_db.py` (and read by `backend/scripts/rbac_and_tier_e2e.py`). |
| `CORS_ORIGINS` | Backend | Comma-separated allowed frontend origins (exact deployed HTTPS origin in production). |
| `FILE_ENCRYPTION_KEY` | Backend | Optional Fernet key for encrypting compressed PDFs and profile photos at rest (`python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`). |
| `FLASK_DEBUG` | Backend | `False` in production (`True` only for local dev). |
| `VITE_API_BASE_URL` | Frontend | Build-time HTTPS base URL of the deployed Flask API (injected via Docker `--build-arg` or GitHub Actions variable). |

---

## Local Setup & Database Seeding

### Prerequisites
- Python 3.11+
- Node.js 20+
- MySQL 8.0 (local service or cloud instance)
- MongoDB (local service or MongoDB Atlas URI; audit logging degrades gracefully if offline, while file uploads return HTTP `503` if MongoDB is unreachable)

### 1. Environment Variables
```powershell
Copy-Item .env.example .env
# Edit .env and set DB_PASSWORD, SEED_ADMIN_PASSWORD, SEED_STUDENT_PASSWORD (12+ chars), AUTH_SECRET (32+ chars),
# CORS_ORIGINS, FILE_ENCRYPTION_KEY, and MONGO_URI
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

*(If upgrading an older database manually instead of running `azure_setup_db.py`, run the migrations in order: `database/migrations/001_option3_upgrade.sql`, `database/002_verification_and_intelligence.sql`, `database/003_rbac_and_tier_standardization.sql`, and `database/004_profile_photos.sql`.)*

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

### 5. Run End-to-End Automated Verification Suite
With Flask running against real MySQL + MongoDB:
```powershell
python backend/scripts/rbac_and_tier_e2e.py
```
Covers: (1) Auth, password length & case normalization, (2) Two-Tier Admin RBAC & branch scoping across directory/verifications/analytics/exports/interviews/reports, (3) PDF magic-header validation, `5 MB` cap, duplicate-pending `409` checks & standardized offer-proof round-trip, (4) Tier classification, `403` unverified-resume & backlog/CGPA boundaries, (5) Concurrent race-condition locking (`[200, 409]` on resumes, academic requests, and applications), (6) Drive Close/Reopen blocking (`400 DRIVE_CLOSED`), (7) Interview allocator diagnostics & `GET /interviews` ordering fields, (8) Rejected offer persistence & `SUPER_ADMIN` bidirectional overrides (`Rejected -> Approved -> Rejected`) with `Highest_Offer_Tier` recalculation, (9) Deactivated coordinator JWT invalidation (`401`), and (10) Immutable MongoDB `DECISION_OVERRIDE` audit log verification.

*(To reset local data back to the clean seeded state, re-run `python database/azure_setup_db.py` or `database/reset_db.sql`.)*

---

## Production Docker Deployment (GHCR + Azure Container Apps)

See [DEPLOYMENT.md](DEPLOYMENT.md) for the complete GitHub Actions (`.github/workflows/publish-ghcr.yml`), Azure Database for MySQL Flexible Server, MongoDB Atlas, and Azure Container Apps walkthrough.

### Backend Container
```bash
docker build -t placement-platform-backend:latest .
docker run -p 5000:5000 \
  -e DB_HOST=<mysql-host> -e DB_USER=<user> -e DB_PASSWORD=<pass> -e DB_NAME=placement_platform \
  -e DB_SSL_MODE=REQUIRED -e DB_POOL_SIZE=4 \
  -e MONGO_URI=<mongodb-atlas-uri> -e MONGO_DB_NAME=placement_platform \
  -e AUTH_SECRET=<32-plus-char-random-secret> \
  -e FILE_ENCRYPTION_KEY=<fernet-key> \
  -e CORS_ORIGINS=https://<your-frontend-domain> \
  -e FLASK_DEBUG=False \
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
|-- .github/workflows/
|   +-- publish-ghcr.yml              # CI verify + GHCR build/push for backend & frontend
|-- backend/
|   |-- app.py                        # Flask REST API, CORS, PDF/photo validation, RBAC
|   |-- auth.py                       # Fail-fast AUTH_SECRET, JWT & Two-Tier RBAC decorators
|   |-- db_config.py                  # Pooled MySQL connector with optional TLS & tx guards
|   |-- mongo_config.py               # MongoDB Atlas immutable audit logger & GridFS helpers
|   |-- scripts/
|   |   +-- rbac_and_tier_e2e.py      # Full E2E, RBAC, concurrency, photo & override suite
|   +-- services/
|       |-- eligibility.py            # 4-gate eligibility & Tier 1/2/3 upgrade policy
|       |-- duplicate_check.py        # Strict USN / Email / Drive duplicate guard
|       |-- resume_parser.py          # PDF text extraction & skill-gap analyzer
|       |-- resume_generator.py       # Standardized RNSIT PDF resume generator
|       |-- slot_allocator.py         # Round-robin allocator, overflow guard & diagnostics
|       |-- skill_radar.py            # Campus skill demand vs. supply gap radar
|       +-- notifications.py          # MySQL notification helper
|-- database/
|   |-- schema.sql                    # Complete 12-table MySQL schema, view & triggers
|   |-- sample_data.sql               # RNSIT synthetic seed dataset
|   |-- azure_setup_db.py             # Quote-aware automated schema & seed loader
|   |-- generate_seed_pdfs.py         # Idempotent placeholder PDF generator for seed data
|   |-- 002_verification_and_intelligence.sql
|   |-- 003_rbac_and_tier_standardization.sql
|   |-- 004_profile_photos.sql
|   |-- reset_db.sql
|   +-- migrations/
|       +-- 001_option3_upgrade.sql
|-- docs/
|   |-- diagrams/                     # Ready for live deployment screenshots
|   +-- planning/                     # Master spec, architecture, plan & UI system
|-- frontend/
|   |-- public/
|   |   |-- campus-hero.webp          # Optimized sign-in campus photo
|   |   +-- favicon.svg               # Custom RNSIT serif R monogram favicon
|   |-- src/
|   |   |-- api.js                    # Env-driven API client, GET/photo blob caches & downloads
|   |   |-- constants/branches.js     # Canonical branches & Tier 1/2/3 labels
|   |   |-- context/                  # ThemeContext (Dark/Light) & ToastContext
|   |   |-- components/               # Layout, UserAvatar, AdminProfileModal, StudentSummaryModal, Modal, ConfirmModal
|   |   +-- pages/
|   |       |-- Common/Login.jsx
|   |       |-- Student/              # Dashboard, JobsHub, ResumeVault, Profile, UploadReport
|   |       +-- Admin/                # Analytics, Drives, Applications, Verifications, Interviews, etc.
|   |-- Dockerfile                    # Multi-stage Node 20 -> Nginx Alpine build
|   |-- nginx.conf                    # SPA fallback, /healthz probe & security headers
|   +-- .env.production               # Build-time VITE_API_BASE_URL guidance
|-- Dockerfile                        # Production Python 3.11 Slim + Gunicorn image
|-- DEPLOYMENT.md                     # GHCR + Microsoft Azure for Students deployment guide
|-- requirements.txt                  # Python dependencies (cryptography, Pillow>=10.0.1, gunicorn)
+-- .env.example                      # Environment variable template
```

---

## Author

Individual submission by **Prashant Gourav** for the **RNSIT Software Automation Internship** final-round assignment (Problem Statement 3: Student Placement & Career Intelligence Platform).
