# MASTER PROJECT SPECIFICATION (SCOPE LOCK)
**Project:** RNSIT Placement & Career Intelligence Platform  
**Assignment Track:** RNS Institute of Technology — Software Automation Internship (Problem Statement 3)  
**Owner:** Prashant Gourav (Individual Submission)  
**Status:** LOCKED — Do not add unapproved features or alter agreed contracts without explicit user approval.

---

## 1. Project Identity & Hard Guardrails
1. **Strict Branding:** Brand the entire application, database, README, and UI as **RNSIT Placement & Career Intelligence Platform**.
2. **Clean History & Attribution:** Zero mentions of previous academic projects, old team members, "Internexus", or any third-party placement portals anywhere in code, SQL, comments, or UI.
3. **Interview-Ready Modularity:** Every automation rule and verification workflow must live in clean, well-commented, deterministic Python service modules (`backend/services/`) that can be explained and modified line-by-line during technical interviews.
4. **No External Paid APIs:** All parsing, analytics, PDF generation, and scheduling must be 100% deterministic using open-source Python libraries (`pypdf`, `reportlab`, `mysql-connector-python`, `pymongo`).
5. **Tech Stack Lock:**
   - **Frontend:** React + Vite + Tailwind CSS + Recharts + Lucide React
   - **Backend:** Python Flask REST API + JWT (`role`, `user_id`, `email`, `usn`)
   - **Relational DB:** MySQL (`placement_platform`)
   - **Audit/Event Store:** MongoDB Atlas (`placement_platform`)

---

## 2. Core Functional Requirements (Assignment Spec + Enhanced Workflows)

### 2.1 User Roles & Access Control
- **Student (`role = 'student'`):** Authenticated access to own profile, academic verification submissions, multi-resume vault, drive eligibility & skill-gap insights, applications, off-campus offers, interview schedule, and notifications.
- **Admin / Placement Coordinator (`role = 'admin'`):** Authenticated access to verification queues (academics, resumes, direct offers), company & drive management, eligibility inspection, application shortlisting, automated interview slot allocation, placement analytics, campus skill-gap radar, broadcasts, and live automation audit feed.

### 2.2 Student Portal Capabilities
1. **Rich Student Profile & Readiness Score:**
   - Displays initials avatar, USN, Branch, Semester, Batch Year, GitHub/LinkedIn links, Bio, Career Journey & Activity summary, and Change Password form.
   - Displays a deterministic **Profile Readiness Score (0–100%)**: Basic Profile (20%) + Verified Academics (25%) + At Least One Verified Resume (30%) + GitHub/LinkedIn Links (15%) + Skills Populated (10%).
2. **Anti-Fraud Academic Verification Gate:**
   - Students **cannot** directly mutate verified `CGPA` or `Active_Backlogs`.
   - Submitting academic updates creates an `ACADEMIC_VERIFICATION_REQUEST` with `Proposed_CGPA`, `Proposed_Backlogs`, and an uploaded PDF marksheet/result proof.
   - Until approved by an Admin, the eligibility engine strictly uses the previously verified values.
3. **Multi-Resume Vault & Standardized Resume Generator:**
   - Students can upload multiple labeled PDF resume versions (e.g., `"SDE V2"`, `"Cybersecurity V1"`), designate one as `Default`, and see which drives each resume was used for.
   - **Verification Gate:** Newly uploaded resumes enter with `Verification_Status = 'Pending'`. Skills are parsed immediately via `pypdf` for admin review, but only **`Verified`** resumes can be attached to job applications (`POST /apply` blocks unverified resumes with `403`).
   - **Auto-Stale Detection:** Each resume stores `Snapshot_CGPA` and `Snapshot_Backlogs` at upload time. If the student's verified academics later change, the resume is automatically flagged as **`Outdated Academics`**.
   - **1-Click Standardized PDF Resume Generator:** Generates a clean, college-formatted PDF resume from the student's verified profile and skills using `reportlab` and saves it to the vault.
4. **3-Tab Jobs Hub (`Opportunities | Applications | Offers`):**
   - **Opportunities Tab:** Lists active Internship & Full-Time drives with `Eligible` / `Non-Eligible` toggle filters, an **Overall Summary KPI Card** (Total, Eligible, Non-Eligible, Applications, Offers), explicit eligibility status + failure reasons, and inline **Skill-Gap Analysis** (match % radial ring + matched/missing skill chips).
   - **Applications Tab:** 4-stage application tracking (`Applied → Shortlisted → Selected / Rejected`), attached resume reference, match score snapshot, and existing internship report upload workflow.
   - **Offers Tab:** Displays both on-campus selected offers and student-submitted **Direct / Off-Campus Offers** (`+ Report Direct Offer` with company, role, offer type, CTC/stipend, offer letter PDF, and TPO approval status).
5. **Interview Schedule & Notifications:**
   - Dedicated view of assigned interview slots (date, time window, panel, venue/link).
   - Navbar notification bell with unread count and dropdown/page for automated alerts (new eligible drive, deadline update, verification decision, shortlist update, interview slot assigned, admin broadcasts).

### 2.3 Admin / Placement Coordinator Capabilities
1. **Verification Queue (Anti-Fraud Command Center):**
   - Tabbed queue to **Approve / Reject** (with mandatory rejection reason):
     1. Pending Academic Change Requests (view marksheet PDF + current vs. proposed CGPA/backlogs).
     2. Pending Student Resumes (view PDF + auto-extracted skills).
     3. Pending Direct / Off-Campus Offers (view offer letter PDF + package/tier).
2. **Company & Drive Management:**
   - Full CRUD for Companies (Name, Industry, Website, Default Tier) and Drives (`Job_Type`, `Package_LPA`, `Placement_Tier`, `Required_Skills`, `Min_CGPA`, `Max_Backlogs`, `Allowed_Branches`, `Drive_Date`, `Deadline`, `Status`).
   - **Drive Eligibility Inspector:** Inspect every eligible vs. ineligible student for a drive with exact failure reasons.
3. **Faceted Talent Directory:**
   - Filter students by Keyword (name/USN/skill), Branch, Batch Year, Min CGPA, Max Backlogs, and Placement Tier Status (`Unplaced`, `Standard`, `Dream`, `Super Dream`).
4. **Application Review & Automated Interview Slot Allocator:**
   - Review applications sorted by `Resume_Match_Score` and `CGPA`, update stages, and review internship reports.
   - Configure drive interview date, start/end time, slot duration, and panel count; execute 1-click deterministic round-robin allocation; inspect panel timelines and cancel/reallocate slots.
5. **Placement Analytics, Funnel, Skill Radar & Exports:**
   - KPI overview cards, **Department-wise Placement Chart**, **Company-wise Hiring Chart**, and **Drive Conversion Funnel** (`Eligible → Applied → Shortlisted → Selected`).
   - **Campus Skill Demand vs. Supply Gap Radar** (Creative Feature #4).
   - **Live Automation Audit Feed** from MongoDB Atlas (Creative Feature #6).
   - 1-click **Download CSV / PDF Reports** (`applications`, `placements`, `eligibility`).
   - **Targeted Broadcast Composer** (send announcement to all students or specific branch/batch).

---

## 3. Core Automation Engines (6 Total — 4 Assignment + 2 Policy/Intelligence)

| # | Engine / Module | Exact Deterministic Behavior |
| :--- | :--- | :--- |
| **1** | **Automated Eligibility & Tier Policy Engine** (`services/eligibility.py`) | Evaluates 4 gates: (a) Verified `CGPA >= Min_CGPA`, (b) Verified `Active_Backlogs <= Max_Backlogs`, (c) `Branch` in `Allowed_Branches`, and (d) **Placement Tier & One-Offer Policy** (`Standard < 6 LPA`, `Dream 6–12 LPA`, `Super Dream > 12 LPA` — a student holding an approved offer at Tier $T$ is blocked from drives at Tier $\le T$ and remains eligible only for strictly higher tiers; Internships do not block Full-Time drives). Syncs `DRIVE_ELIGIBILITY` and logs to MongoDB. |
| **2** | **Duplicate Application Detection** (`services/duplicate_check.py`) | Checks `(Student_ID, Internship_ID)` plus USN/Email uniqueness per drive. Returns HTTP `409 Conflict` and logs blocked attempts to MongoDB. |
| **3** | **Resume Parser & Skill-Gap Analyzer** (`services/resume_parser.py`) | Extracts text from PDF via `pypdf`, normalizes skills using an alias-aware word-boundary dictionary, computes `match_score = round((matched / required) * 100, 2)`, returns matched + missing skill arrays, and logs to MongoDB. |
| **4** | **Automated Interview Slot Allocator** (`services/slot_allocator.py`) | Deterministic round-robin scheduler across $P$ panels. Sorts shortlisted candidates by `(Resume_Match_Score DESC, CGPA DESC, Student_ID ASC)`, enforces zero panel overlap and zero student overlap across drives, writes to `INTERVIEW_SLOT`, notifies students, and logs batch results to MongoDB. |
| **5** | **Campus Skill Demand vs. Supply Gap Radar** (`services/skill_radar.py`) | Aggregates `Required_Skills` frequency across all open/active drives vs. `Parsed_Skills` coverage across verified student resumes. Computes `demand_pct`, `supply_pct`, and `gap_score = demand_pct - supply_pct` to rank the top campus-wide training priorities. |
| **6** | **Live Automation Audit & Notification Pipeline** (`mongo_config.py` + `services/notifications.py`) | Every automated trigger (eligibility recompute, duplicate block, tier block, academic approval, resume verification, slot allocation, offer approval) writes a structured event to MongoDB Atlas (exposed via Admin Audit Feed) and inserts targeted student notifications in MySQL. |

---

## 4. Explicit Out-of-Scope List (DO NOT BUILD)
- Real-time 1-on-1 student messaging / WebSocket chat.
- External LLM / OpenAI / Gemini API calls at runtime.
- OAuth / Google / GitHub SSO or email/SMS/WhatsApp OTP gateways.
- Dark mode switcher or mobile app download QR codes.
- Predictive ML salary forecasting or custom drag-and-drop report builders.
