# RNSIT Placement & Career Intelligence Platform

A placement management and automation platform for students and placement coordinators.

**Software Automation Internship, RNS Institute of Technology. Problem Statement 3.**

![Python](https://img.shields.io/badge/Python-3.11-3776AB)
![Flask](https://img.shields.io/badge/Flask-REST_API-000000)
![React](https://img.shields.io/badge/React-19-61DAFB)
![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248)
![Azure](https://img.shields.io/badge/Azure-Container_Apps-0078D4)

## Quick links

| Resource | Link |
| :--- | :--- |
| Live application | [Open the portal](https://internship-portal-frontend.lemongrass-caaf84c0.uaenorth.azurecontainerapps.io/) |
| API health check | [API health](https://internship-backend.lemongrass-caaf84c0.uaenorth.azurecontainerapps.io/health) |
| Demo video | `TODO: video link` |
| Presentation | [View presentation](docs/ppt/Prashant_Gourav_PS3_Placement_Platform.pptx) |

Demo login details are shared with the evaluation panel by email. The first request after an idle period may take a while as the server starts.

## Contents

[Features](#features) · [Automation](#automation) · [Screenshots](#screenshots) · [Architecture](#architecture) · [Setup](#setup) · [API](#api-overview) · [Security](#security) · [Testing](#testing) · [Assignment coverage](#assignment-coverage)

## Features

**Students**
- Profile with academic verification backed by marksheet proof
- Multiple resume versions, plus a generated RNSIT resume
- Eligibility with reasons, skill-gap analysis and applications
- Off-campus offer reporting, interview slots and notifications
- Internship report upload

**Placement team**
- Company and recruitment drive management
- Verification of academics, resumes and offers
- Application review and interview slot allocation
- Placement analytics, skill radar, audit feed and CSV/PDF export
- Two admin roles: Super Admin and branch-scoped Coordinator

## Automation

| Workflow | What happens automatically |
| :--- | :--- |
| Eligibility and tier policy | Checks CGPA, backlogs, branch and current offer tier |
| Duplicate detection | Blocks repeat applications by student, USN or email |
| Resume parsing | Extracts skills from the uploaded PDF |
| Skill-gap analysis | Scores a resume against a drive's required skills |
| Interview allocation | Assigns non-overlapping slots across panels |
| Skill radar | Compares skill demand with verified student supply |
| Notifications and audit | Alerts students and records key actions |

**Placement tiers:** Tier 3 is below ₹6 LPA, Tier 2 is ₹6 to 12 LPA, and Tier 1 is above ₹12 LPA. A student with an offer can apply only to a higher full-time tier. Internships do not block full-time drives.

## Screenshots

| Sign in | Student dashboard |
| :---: | :---: |
| ![Sign in](docs/screenshots/sign_in.png) | ![Student dashboard](docs/screenshots/student_dashboard.png) |
| **Jobs and eligibility** | **Resume vault** |
| ![Jobs and eligibility](docs/screenshots/jobs_and_eligibility.png) | ![Resume vault](docs/screenshots/resume_vault.png) |
| **Admin analytics** | **Verification queue** |
| ![Admin analytics](docs/screenshots/admin_analytics.png) | ![Verification queue](docs/screenshots/verification_queue.png) |
| **Interview allocation** | **Drive management** |
| ![Interview allocation](docs/screenshots/interview_allocation.png) | ![Drive management](docs/screenshots/drive_management.png) |

## Architecture

![Architecture diagram](docs/diagrams/architecture_diagram.png)

### Technology choices

| Technology | Reason |
| :--- | :--- |
| React, Vite, Tailwind CSS | Reusable components, fast builds, responsive layout |
| Flask | Small REST API with business rules in separate service modules |
| MySQL | Transactions, foreign keys and unique constraints for placement records |
| MongoDB Atlas, GridFS | Flexible audit events and file storage that survives restarts |
| pypdf, reportlab | Predictable PDF parsing and generation without paid APIs |
| Docker, GHCR, Azure | Repeatable builds and hosting on student credits |

### Folder structure

```text
placement-career-platform/
|-- .github/workflows/
|   +-- publish-ghcr.yml                 # CI checks + GHCR build/push for both images
|-- backend/
|   |-- app.py                           # Flask REST API, RBAC, uploads, analytics exports
|   |-- auth.py                          # JWT signing, verification & Two-Tier RBAC decorators
|   |-- db_config.py                     # Pooled MySQL connection with optional TLS & tx guards
|   |-- mongo_config.py                  # MongoDB Atlas audit logger & GridFS helpers
|   |-- scripts/
|   |   +-- rbac_and_tier_e2e.py         # E2E, RBAC, concurrency, deadline & photo test suite
|   +-- services/
|       |-- eligibility.py               # 4-gate eligibility & Tier 1/2/3 upgrade policy
|       |-- duplicate_check.py           # Duplicate application guard (ID / USN / Email)
|       |-- resume_parser.py             # PDF text extraction & skill-gap analyzer
|       |-- resume_generator.py          # Standardized RNSIT PDF resume generator
|       |-- slot_allocator.py            # Round-robin non-overlapping interview scheduler
|       |-- skill_radar.py               # Campus skill demand vs. supply gap radar
|       +-- notifications.py             # MySQL notification dispatcher
|-- database/
|   |-- schema.sql                       # 12-table MySQL schema, view & CGPA triggers
|   |-- sample_data.sql                  # Synthetic seed data (placeholder password hashes)
|   |-- azure_setup_db.py                # Creates DB, applies schema/seed, hashes passwords & syncs eligibility
|   |-- reset_demo_db.py                 # Drops, recreates & re-seeds DB (--yes, optional --clear-mongo)
|   |-- generate_seed_pdfs.py            # Generates placeholder PDFs for seeded resumes/proofs/reports
|   |-- 002_verification_and_intelligence.sql
|   |-- 003_rbac_and_tier_standardization.sql
|   |-- 004_profile_photos.sql
|   |-- reset_db.sql
|   +-- migrations/
|       +-- 001_option3_upgrade.sql
|-- docs/
|   |-- diagrams/architecture_diagram.png
|   |-- planning/                        # Project spec, architecture, plan & UI design system
|   |-- ppt/Prashant_Gourav_PS3_Placement_Platform.pptx
|   +-- screenshots/                     # README portal screenshots (8 PNGs)
|-- frontend/
|   |-- public/                          # campus-hero.webp, favicon.svg
|   |-- src/
|   |   |-- api.js                       # API client, GET/photo blob caches & downloads
|   |   |-- App.jsx                      # Route table & role guards
|   |   |-- constants/branches.js        # Allowed branches & tier labels
|   |   |-- context/                     # ThemeContext (Dark/Light) & ToastContext
|   |   |-- components/                  # Layout, UserAvatar, AdminProfileModal, StudentSummaryModal, Modal, ConfirmModal
|   |   +-- pages/
|   |       |-- Common/Login.jsx
|   |       |-- Student/                 # StudentDashboard, JobsHub, ResumeVault, StudentProfile, UploadReport
|   |       +-- Admin/                   # AdminDashboard, ManageDrives, VerifyApplications, VerificationQueue,
|   |                                    # InterviewAllocator, StudentDirectory, CompanyDirectory, ReviewReports,
|   |                                    # Broadcasts, ManageAdmins
|   |-- Dockerfile                       # Multi-stage Node 20 -> Nginx Alpine build
|   +-- nginx.conf                       # SPA fallback, /healthz probe & security headers
|-- Dockerfile                           # Python 3.11-slim + Gunicorn + pre-generated seed PDFs
|-- DEPLOYMENT.md                        # GHCR + Microsoft Azure for Students deployment guide
|-- requirements.txt                     # Python dependencies
+-- .env.example                         # Environment variable template
```

## Setup

**Prerequisites:** Python 3.11+, Node.js 20+, MySQL 8.0 and MongoDB (local or Atlas). MongoDB is required for file uploads (upload routes return HTTP `503` if MongoDB is unreachable; audit logging degrades gracefully).

### 1. Clone and configure

```bash
git clone https://github.com/prashant25gourav/placement-career-platform.git
cd placement-career-platform
cp .env.example .env
```

| Variable | Purpose |
| :--- | :--- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `DB_SSL_MODE`, `DB_SSL_CA` | Optional MySQL TLS mode (`DISABLED`, `REQUIRED`, `VERIFY_CA`, `VERIFY_IDENTITY`) and CA bundle path |
| `DB_POOL_SIZE` | Optional per-worker MySQL pool size (default `16`) |
| `MONGO_URI`, `MONGO_DB_NAME`, `MONGO_ACTIVITY_COLLECTION` | MongoDB connection and audit collection |
| `AUTH_SECRET` | JWT signing key, 32+ random characters |
| `FILE_ENCRYPTION_KEY` | Fernet key for stored PDFs and profile photos (optional) |
| `CORS_ORIGINS` | Allowed frontend addresses |
| `SEED_ADMIN_PASSWORD`, `SEED_STUDENT_PASSWORD` | Passwords for seeded accounts, 12+ characters (used by setup, reset and E2E scripts) |
| `FLASK_DEBUG` | `False` in production |
| `VITE_API_BASE_URL` | Frontend build-time backend URL (defaults to `http://localhost:5000` in local dev) |

### 2. Create and seed the database

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python database/azure_setup_db.py
python database/generate_seed_pdfs.py
```

To wipe, recreate and re-seed an existing local/demo database (plus optionally clear MongoDB audit logs and GridFS files):

```bash
python database/reset_demo_db.py --yes
python database/reset_demo_db.py --yes --clear-mongo
```

### 3. Run

```bash
# Terminal 1: API on http://127.0.0.1:5000
cd backend && python app.py

# Terminal 2: portal on http://localhost:5173
cd frontend && npm install && npm run dev
```

For cloud hosting, see [DEPLOYMENT.md](DEPLOYMENT.md).

## API overview

Protected routes need `Authorization: Bearer <token>`.

| Area | Example endpoints |
| :--- | :--- |
| Authentication | `POST /login-student`, `POST /login-faculty` |
| Resumes | `GET`, `POST /students/<id>/resumes` |
| Drives | `GET /internships`, `GET /drives/<id>/eligibility` |
| Applications | `POST /apply` (blocks closed drives and past IST deadlines with `400`), `PUT /update-status` |
| Interviews | `POST /interviews/allocate`, `GET /interviews` |
| Offers | `GET`, `POST /offers` |
| Analytics | `GET /analytics/summary`, `GET /analytics/export` |

## Security

- Hashed passwords and signed JWTs
- Role checks and branch-level access for coordinators
- PDF and image validation with size limits
- Compression of stored PDFs, with optional encryption for PDFs and profile photos
- Conflict checks so two admins cannot both decide the same request

## Testing

With the API running against a disposable local database and `SEED_ADMIN_PASSWORD` / `SEED_STUDENT_PASSWORD` set (12+ characters each):

```bash
python backend/scripts/rbac_and_tier_e2e.py
```

The suite covers access control, tier rules, IST deadlines, file checks, concurrent decisions, overrides and photo uploads.

## Assignment coverage

| Required module | Where to find it |
| :--- | :--- |
| Student profiles and academic records | Profile, Talent Directory |
| Resume upload and management | Resume Vault |
| Company registration and job postings | Companies, Drives |
| Eligibility management | Drives, Jobs Hub |
| Drive and application management | Drives, Applications |
| Assessment and interview scheduling | Interview Slots |
| Internship and placement tracking | Offers, Reports |
| Placement analytics | Admin dashboard |

All core automation workflows for Problem Statement 3 are listed under [Automation](#automation), with company-wise and department-wise analytics on the admin dashboard.

**Advanced functionalities:** automatic eligibility calculation, resume parsing and information extraction, skill-gap analysis, automated interview slot allocation, duplicate application detection, and company-wise and department-wise analytics.

## Author

**Prashant Gourav**, BE CSE (Cyber Security), RNSIT
