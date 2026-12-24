# ARCHITECTURE, DATABASE SCHEMA & API CONTRACT
**Database Name:** `placement_platform` (MySQL + MongoDB Atlas)  
**Baseline Already Completed (Phase 1):** `schema.sql`, `001_option3_upgrade.sql`, `backend/services/{eligibility,duplicate_check,resume_parser,slot_allocator}.py`, 42 Flask routes.

---

## 1. Incremental MySQL Migration (`database/002_verification_and_intelligence.sql`)
Do NOT drop or break Phase 1 tables. Apply the following additive schema changes (and mirror them in `database/schema.sql` for fresh setups):

### 1.1 Alter Existing Tables
- **`STUDENT`:**
  - `Batch_Year INT DEFAULT 2028`
  - `GitHub_URL VARCHAR(255) NULL`
  - `LinkedIn_URL VARCHAR(255) NULL`
  - `Bio TEXT NULL`
  - `Highest_Offer_Tier ENUM('None', 'Standard', 'Dream', 'Super Dream') DEFAULT 'None'`
- **`INTERNSHIP` (Drives table):**
  - `Package_LPA DECIMAL(6,2) NULL` (for Full-Time LPA; Stipend remains for Internships)
  - `Placement_Tier ENUM('Internship', 'Standard', 'Dream', 'Super Dream') DEFAULT 'Internship'`
- **`APPLICATION`:**
  - `Resume_ID INT NULL` (FK → `STUDENT_RESUME.Resume_ID`, ON DELETE SET NULL)

### 1.2 New Tables
1. **`STUDENT_RESUME`**
   - `Resume_ID INT AUTO_INCREMENT PRIMARY KEY`
   - `Student_ID INT NOT NULL` (FK → `STUDENT.Student_ID`, ON DELETE CASCADE)
   - `Label VARCHAR(100) NOT NULL`
   - `File_Path VARCHAR(255) NOT NULL`
   - `Parsed_Skills TEXT NULL` (JSON array string)
   - `Is_Default BOOLEAN DEFAULT FALSE`
   - `Verification_Status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Pending'`
   - `Admin_Remarks VARCHAR(255) NULL`
   - `Snapshot_CGPA DECIMAL(4,2) NOT NULL`
   - `Snapshot_Backlogs INT NOT NULL DEFAULT 0`
   - `Uploaded_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
   - `Verified_At TIMESTAMP NULL`

2. **`ACADEMIC_VERIFICATION_REQUEST`**
   - `Request_ID INT AUTO_INCREMENT PRIMARY KEY`
   - `Student_ID INT NOT NULL` (FK → `STUDENT.Student_ID`, ON DELETE CASCADE)
   - `Current_CGPA DECIMAL(4,2) NOT NULL`
   - `Proposed_CGPA DECIMAL(4,2) NOT NULL`
   - `Current_Backlogs INT NOT NULL DEFAULT 0`
   - `Proposed_Backlogs INT NOT NULL DEFAULT 0`
   - `Proof_File_Path VARCHAR(255) NOT NULL`
   - `Status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending'`
   - `Admin_Remarks VARCHAR(255) NULL`
   - `Reviewed_By INT NULL`
   - `Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
   - `Reviewed_At TIMESTAMP NULL`

3. **`DIRECT_OFFER`**
   - `Offer_ID INT AUTO_INCREMENT PRIMARY KEY`
   - `Student_ID INT NOT NULL` (FK → `STUDENT.Student_ID`, ON DELETE CASCADE)
   - `Company_Name VARCHAR(150) NOT NULL`
   - `Role VARCHAR(150) NOT NULL`
   - `Offer_Type ENUM('Internship', 'Full-Time') NOT NULL`
   - `Package_LPA DECIMAL(6,2) NULL`
   - `Stipend_Monthly INT NULL`
   - `Placement_Tier ENUM('Internship', 'Standard', 'Dream', 'Super Dream') NOT NULL`
   - `Offer_Letter_Path VARCHAR(255) NOT NULL`
   - `Status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending'`
   - `Admin_Remarks VARCHAR(255) NULL`
   - `Reviewed_By INT NULL`
   - `Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP`
   - `Reviewed_At TIMESTAMP NULL`

4. **`NOTIFICATION`**
   - `Notification_ID INT AUTO_INCREMENT PRIMARY KEY`
   - `Target_Student_ID INT NULL` (NULL = broadcast; FK → `STUDENT.Student_ID`, ON DELETE CASCADE)
   - `Target_Branch VARCHAR(50) NULL` (NULL = all branches)
   - `Category ENUM('Drive', 'Verification', 'Interview', 'Offer', 'Broadcast') NOT NULL`
   - `Title VARCHAR(150) NOT NULL`
   - `Message TEXT NOT NULL`
   - `Is_Read BOOLEAN DEFAULT FALSE`
   - `Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP`

---

## 2. Placement Tier Classification Rule (Deterministic)
- If `Job_Type == 'Internship'` → `Placement_Tier = 'Internship'`
- If `Job_Type == 'Full-Time'`:
  - `Package_LPA < 6.0` → `'Standard'`
  - `6.0 <= Package_LPA <= 12.0` → `'Dream'`
  - `Package_LPA > 12.0` → `'Super Dream'`
- **Tier Rank Order:** `None (0) < Standard (1) < Dream (2) < Super Dream (3)`
- **Eligibility Rule:** For Full-Time drives, if `rank(student.Highest_Offer_Tier) >= rank(drive.Placement_Tier)`, mark **Ineligible** with reason: `"Already placed in {Highest_Offer_Tier} tier — eligible only for higher-tier drives"`.

---

## 3. MongoDB Atlas Audit Event Contract (`activity_logs` collection)
Every automation event logged via `log_automation_event(...)` must follow this exact structure:
```json
{
  "activity_type": "ELIGIBILITY_RECOMPUTED | DUPLICATE_BLOCKED | TIER_POLICY_BLOCKED | RESUME_PARSED | RESUME_VERIFIED | ACADEMIC_VERIFIED | SLOTS_ALLOCATED | OFFER_APPROVED | BROADCAST_SENT",
  "actor_role": "student | admin | system",
  "actor_id": 12,
  "entity_type": "drive | student | resume | application | interview | offer",
  "entity_id": 5,
  "summary": "Human-readable single-line summary for the Admin Live Audit Feed",
  "metadata": {},
  "timestamp": "ISO-8601 UTC"
}
```

---

## 4. Phase 1.5 REST API Delta Contract

### A. Auth & Profile
- `POST /auth/change-password` — `[Auth]` Body: `{ current_password, new_password }`. Verifies PBKDF2 hash and updates password.
- `PUT /students/<id>` — `[Student self]` Updates ONLY non-restricted profile fields (`Bio`, `GitHub_URL`, `LinkedIn_URL`, `Batch_Year`, `Semester`). Must ignore/reject direct edits to `CGPA` and `Active_Backlogs`.
- `GET /students/<id>/readiness` — `[Student self | Admin]` Returns `{ score, breakdown: { profile, academics_verified, resume_verified, links, skills } }`.

### B. Anti-Fraud Verification Gate (Academics & Resumes)
- `POST /students/<id>/academic-verification` — `[Student self]` Multipart form (`proposed_cgpa`, `proposed_backlogs`, `proof_pdf`). Creates `Pending` request.
- `GET /students/<id>/academic-verification` — `[Student self | Admin]` Lists student's verification requests.
- `GET /admin/verifications/academics` — `[Admin]` Lists academic verification requests (filterable by `status`).
- `PATCH /admin/verifications/academics/<req_id>` — `[Admin]` Body: `{ status: 'Approved'|'Rejected', remarks }`. On `Approved`: atomically updates `STUDENT.CGPA` & `Active_Backlogs`, triggers `sync_student_eligibility_all_drives(student_id)`, logs `ACADEMIC_VERIFIED` to MongoDB, inserts `Verification` notification.
- `GET /admin/verifications/academics/<req_id>/proof` — `[Admin | Student owner]` Downloads marksheet proof PDF.

### C. Multi-Resume Vault & Generator
- `GET /students/<id>/resumes` — `[Student self | Admin]` Returns all resume versions with computed `is_outdated` boolean (`Snapshot_CGPA != student.CGPA or Snapshot_Backlogs != student.Active_Backlogs`) and `used_in_drives` list.
- `POST /students/<id>/resumes` — `[Student self]` Multipart form (`label`, `resume_pdf`, `set_default`). Saves file, runs `resume_parser.py`, sets `Verification_Status = 'Pending'`, snapshots current CGPA/backlogs.
- `POST /students/<id>/resumes/generate` — `[Student self]` Uses `reportlab` to generate a standardized RNSIT PDF resume from verified student data, stores it in `STUDENT_RESUME` as `Verified` (since it uses system-verified data), and returns the record + download URL.
- `PATCH /students/<id>/resumes/<resume_id>/default` — `[Student self]` Marks selected resume as `Is_Default = TRUE` (unsets others).
- `DELETE /students/<id>/resumes/<resume_id>` — `[Student self]` Deletes resume if not attached to an active application.
- `GET /admin/verifications/resumes` — `[Admin]` Lists resumes filterable by `status` (`Pending`, `Verified`, `Rejected`).
- `PATCH /admin/verifications/resumes/<resume_id>` — `[Admin]` Body: `{ status: 'Verified'|'Rejected', remarks }`. Logs `RESUME_VERIFIED` to MongoDB and notifies student.
- **Update to `POST /apply`:** Accepts optional `resume_id` (defaults to student's default resume). Must verify that the selected resume exists and has `Verification_Status == 'Verified'`; otherwise returns `403` (`"A verified resume is required to apply for drives"`).

### D. Direct / Off-Campus Offers
- `GET /offers` — `[Student: own offers | Admin: all offers]`
- `POST /offers` — `[Student]` Multipart form (`company_name`, `role`, `offer_type`, `package_lpa`, `stipend_monthly`, `offer_letter_pdf`). Auto-computes `Placement_Tier`, saves as `Pending`.
- `PATCH /admin/offers/<offer_id>` — `[Admin]` Body: `{ status: 'Approved'|'Rejected', remarks }`. On `Approved`: upgrades `STUDENT.Highest_Offer_Tier` if higher, re-syncs student's drive eligibility, logs `OFFER_APPROVED` to MongoDB, notifies student.
- `GET /offers/<offer_id>/letter` — `[Admin | Student owner]` Downloads offer letter PDF.

### E. Intelligence, Audit Feed & Notifications
- `GET /analytics/skill-radar` — `[Admin]` Returns top campus skill gaps: `[{ skill, demand_count, demand_pct, supply_count, supply_pct, gap_score }]`.
- `GET /analytics/funnel/<drive_id>` — `[Admin]` Returns `{ eligible, applied, shortlisted, selected }`.
- `GET /admin/audit-feed` — `[Admin]` Query params: `activity_type`, `limit=50`. Fetches latest events from MongoDB Atlas (`mongo_config.py`).
- `GET /notifications` — `[Student | Admin]` Returns user's targeted + matching branch/global notifications and `unread_count`.
- `PATCH /notifications/<id>/read` — `[Auth]` Marks notification as read.
- `POST /admin/notifications/broadcast` — `[Admin]` Body: `{ title, message, target_branch }`. Inserts broadcast notification and logs `BROADCAST_SENT`.

---

## 5. Frontend Design System & Route Map
- **Visual System (Strict):** Follow `docs/planning/UI_DESIGN_SYSTEM.md` verbatim — Hand-Crafted Institutional Palette (Canvas `#F6F7F9`, Surface `#FFFFFF`, Hairline Borders `#DDE2E9`, RNSIT Navy `#1B365D`, Muted Terracotta `#8C2D19`), `IBM Plex Sans` + `IBM Plex Mono` (`tabular-nums`), flat 1px-bordered geometry, zero gradients/glassmorphism/emojis/AI-slop copy.
- **Layout:** Fixed `232px` left sidebar (drawer on mobile) + `56px` top bar with page title, Notification Bell (numeric unread count), and User Menu.
- **API Config (`frontend/src/api.js`):** Strictly `const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";`.

### Student Routes
- `/student/dashboard` — Readiness Score, KPI Summary, Upcoming Interviews, Recent Alerts
- `/student/jobs` — 3-Tab Hub (`Opportunities` with Eligible/Non-Eligible filter & Skill-Gap Ring | `Applications` | `Offers` with `+ Report Direct Offer`)
- `/student/resumes` — Multi-Resume Vault, Upload PDF, `Pending`/`Verified`/`Outdated Academics` badges, Set Default, 1-Click Generate Resume PDF
- `/student/profile` — Profile Editor, Academic Verification Request form (with marksheet upload & status history), Change Password
- `/student/reports` — Internship Report Upload & Review Status

### Admin Routes
- `/admin/dashboard` — KPI Cards, Branch & Company Placement Charts (`recharts`), Drive Funnel, Campus Skill Gap Radar, Live MongoDB Audit Feed, CSV/PDF Export buttons
- `/admin/verifications` — 3-Tab Verification Queue (`Academics | Resumes | Direct Offers`) with PDF preview/download & Approve/Reject modals
- `/admin/companies` — Company Directory (Add/Delete)
- `/admin/drives` — Manage Drives (Tier auto-tagging, Criteria editor) + Drive Eligibility Inspector modal
- `/admin/applications` — Application Verification, Shortlisting, Resume Match Score sorting, Internship Report review
- `/admin/interviews` — Automated Slot Allocator form + Panel Timeline Schedule viewer
- `/admin/students` — Faceted Talent Directory (Branch, Batch, CGPA, Backlogs, Skill keyword, Placement Tier filters)
- `/admin/broadcasts` — Targeted Branch/Batch Announcement Composer
