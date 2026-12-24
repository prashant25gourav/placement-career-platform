# PHASED IMPLEMENTATION PLAN & ANTI-DRIFT CHECKLIST
**Target Window:** 4 Days Remaining  
**Rule:** Complete one phase at a time. Pass every verification gate and wait for reviewer sign-off before advancing to the next phase.

---

## Phase 1.5 — Backend Delta & Verification Engine (0.5 Day)
**Goal:** Add all verification gates, tier policy, multi-resume vault/generator, direct offers, skill radar, notifications, and live audit feed to the Phase 1 backend.

**Files to Create / Update:**
1. `database/002_verification_and_intelligence.sql` (and update `database/schema.sql` + `database/sample_data.sql` with verified demo resumes, sample offers, and sample notifications).
2. `backend/services/eligibility.py` — Add Placement Tier & One-Offer Policy check + `sync_student_eligibility_all_drives()`.
3. `backend/services/resume_generator.py` — Deterministic RNSIT standardized PDF generator via `reportlab`.
4. `backend/services/skill_radar.py` — Campus Skill Demand vs. Supply Gap aggregator.
5. `backend/services/notifications.py` — Helper to insert MySQL notifications on automated events.
6. `backend/app.py` — Add Phase 1.5 REST routes and enforce verified-resume check in `POST /apply` + restricted CGPA/backlog editing in `PUT /students/<id>`.

**Verification Gate (Must Pass Before Phase 2A):**
- [ ] `python -m py_compile` passes on all backend files with zero errors.
- [ ] Smoke tests verify:
  - Tier policy blocks Standard offer holder from another Standard drive, allows Dream/Super Dream.
  - Unverified resume is blocked by `POST /apply` (`403`).
  - Academic verification approval updates `STUDENT`, flags old resume `is_outdated = True`, and re-syncs eligibility.
  - `resume_generator.py` outputs a valid non-empty PDF.
  - `skill_radar.py` accurately ranks demand vs. supply gaps.
- [ ] Local MySQL initialized with `schema.sql` + `sample_data.sql` and Flask boots cleanly with `.env`.
- [ ] Clean Git commit: `feat(backend): add verification gates, tier policy, resume vault, skill radar, and audit feed`.

---

## Phase 2A — Frontend Shell & Student Portal (1 Day)
**Goal:** Rebrand frontend, configure `api.js` via env var, install `recharts` + `lucide-react`, implement `UI_DESIGN_SYSTEM.md` tokens (`IBM Plex Sans` + `IBM Plex Mono`, RNSIT Navy `#1B365D`, flat 1px-bordered layout, zero AI-slop styling/copy), and complete all Student Portal screens.

**Files to Create / Update:**
1. `frontend/src/api.js` (env-driven base URL + JWT interceptor + error parser).
2. `frontend/src/components/Layout.jsx` (Sidebar, Topbar, Notification Bell dropdown, Role Guard).
3. `frontend/src/pages/Common/Login.jsx` (clean RNSIT Placement & Career Intelligence Platform branding + demo credentials hint).
4. `frontend/src/pages/Student/StudentDashboard.jsx` (Readiness Score, KPIs, Upcoming Interviews, Alerts).
5. `frontend/src/pages/Student/JobsHub.jsx` (3-tab `Opportunities | Applications | Offers`, Eligible/Non-Eligible toggle, Skill-Gap Match Ring, `+ Report Direct Offer` modal).
6. `frontend/src/pages/Student/ResumeVault.jsx` (Multi-resume cards, Upload modal, Status & Outdated badges, Set Default, 1-Click Generate PDF).
7. `frontend/src/pages/Student/StudentProfile.jsx` (Profile editor, Academic Verification Request form + history, Change Password).
8. `frontend/src/pages/Student/UploadReport.jsx` (Refreshed UI wired to existing report endpoint).

**Verification Gate (Must Pass Before Phase 2B):**
- [ ] `npm run build` passes with zero errors or unresolved imports.
- [ ] Zero references to old project names or external portals anywhere in `frontend/`.
- [ ] Full student flow verified against live local Flask backend (login, upload resume, submit academic verification, check eligibility + skill gap, test `403`/`409` error toasts, report direct offer).
- [ ] Clean Git commit: `feat(frontend): implement RNSIT student portal, resume vault, and 3-tab jobs hub`.

---

## Phase 2B — Admin Command Portal & Intelligence Dashboards (1 Day)
**Goal:** Complete all Admin screens, verification queues, automated slot allocator UI, and data visualizations.

**Files to Create / Update:**
1. `frontend/src/pages/Admin/AdminDashboard.jsx` (KPIs, Branch & Company `recharts` Bar Charts, Drive Funnel, Campus Skill Gap Radar chart, Live MongoDB Audit Feed timeline, CSV/PDF Export buttons).
2. `frontend/src/pages/Admin/VerificationQueue.jsx` (3-tab queue: Academics, Resumes, Direct Offers with PDF preview/download & Approve/Reject actions).
3. `frontend/src/pages/Admin/ManageDrives.jsx` (Drive CRUD with Package LPA & auto-tier display + Drive Eligibility Inspector modal).
4. `frontend/src/pages/Admin/InterviewAllocator.jsx` (Auto-allocate form + Panel Timeline schedule view + delete slot).
5. `frontend/src/pages/Admin/StudentDirectory.jsx` (Faceted search & filters by branch, batch, CGPA, backlogs, skills, placement tier).
6. `frontend/src/pages/Admin/VerifyApplications.jsx` (Match-score sorted review + stage transitions).
7. `frontend/src/pages/Admin/CompanyDirectory.jsx` & `Broadcasts.jsx` & `ReviewReports.jsx`.

**Verification Gate (Must Pass Before Phase 3):**
- [ ] `npm run build` passes cleanly.
- [ ] Full admin flow verified locally (approve student's academic change & resume → watch eligibility update → shortlist → auto-allocate slots → verify Campus Skill Gap Radar & MongoDB Audit Feed → download CSV & PDF reports).
- [ ] Clean Git commit: `feat(frontend): implement admin verification queue, slot allocator, skill radar, and analytics`.

---

## Phase 3 — End-to-End QA, Deployment & Submission Package (0.5–1 Day)
**Goal:** Deploy live, capture fresh documentation assets, and submit before deadline.

**Checklist:**
- [ ] Run end-to-end demo script covering all 6 automation/intelligence features + anti-fraud verification gate.
- [ ] Deploy backend (Render/Azure) + frontend (Vercel/Azure) + MySQL + MongoDB Atlas; verify CORS and file uploads.
- [ ] Replace old screenshots in `docs/diagrams/` with fresh screenshots of the live platform.
- [ ] Update `README.md` with live URL, demo credentials, architecture diagram, and tech-stack justification.
- [ ] Build 6–8 slide PPT (Problem, Architecture, 6 Automation Engines, Verification Gate, Live Screenshots).
- [ ] Record 2–3 minute working demo video.
- [ ] Email GitHub link, live URL, PPT, and video to `automation@rnsit.ac.in`.

---

## Agent Anti-Drift Rules (Mandatory)
1. **Never invent undocumented endpoints, column names, or packages** not listed in `ARCHITECTURE_AND_API.md`.
2. **Never break existing Phase 1 endpoints** while adding Phase 1.5 routes.
3. **Never skip verification gates**—always report exact test/build outputs at the end of each phase and wait for approval before moving to the next phase.
4. **Never mention external portals or old project names** in any file, comment, or UI string.
