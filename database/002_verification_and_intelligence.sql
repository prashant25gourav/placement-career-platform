-- ================================================================
-- Incremental Migration 002: Verification Gates, Multi-Resume Vault,
-- Placement Tiers, Direct Offers, & Notifications
-- Additive only — preserves all Phase 1 tables and data.
-- ================================================================

USE placement_platform;

-- 1. STUDENT: add rich profile fields, Highest_Offer_Tier & widen CGPA to support 10.00
ALTER TABLE STUDENT
    MODIFY COLUMN CGPA DECIMAL(4,2),
    ADD COLUMN Batch_Year INT DEFAULT 2028 AFTER Semester,
    ADD COLUMN GitHub_URL VARCHAR(255) NULL AFTER Phone,
    ADD COLUMN LinkedIn_URL VARCHAR(255) NULL AFTER GitHub_URL,
    ADD COLUMN Bio TEXT NULL AFTER LinkedIn_URL,
    ADD COLUMN Highest_Offer_Tier ENUM('None', 'Standard', 'Dream', 'Super Dream') DEFAULT 'None' AFTER Active_Backlogs;

-- 2. INTERNSHIP: add Package_LPA & Placement_Tier
ALTER TABLE INTERNSHIP
    ADD COLUMN Package_LPA DECIMAL(6,2) NULL AFTER Stipend,
    ADD COLUMN Placement_Tier ENUM('Internship', 'Standard', 'Dream', 'Super Dream') DEFAULT 'Internship' AFTER Package_LPA;

-- 3. STUDENT_RESUME: multi-resume vault with verification & stale snapshots
CREATE TABLE IF NOT EXISTS STUDENT_RESUME (
    Resume_ID INT AUTO_INCREMENT PRIMARY KEY,
    Student_ID INT NOT NULL,
    Label VARCHAR(100) NOT NULL,
    File_Path VARCHAR(255) NOT NULL,
    Parsed_Skills TEXT NULL COMMENT 'JSON array string of extracted skills',
    Is_Default BOOLEAN DEFAULT FALSE,
    Verification_Status ENUM('Pending', 'Verified', 'Rejected') DEFAULT 'Pending',
    Admin_Remarks VARCHAR(255) NULL,
    Snapshot_CGPA DECIMAL(4,2) NOT NULL,
    Snapshot_Backlogs INT NOT NULL DEFAULT 0,
    Uploaded_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    Verified_At TIMESTAMP NULL,

    FOREIGN KEY (Student_ID) REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 4. APPLICATION: link selected verified resume
ALTER TABLE APPLICATION
    ADD COLUMN Resume_ID INT NULL AFTER Internship_ID,
    ADD CONSTRAINT fk_application_resume
        FOREIGN KEY (Resume_ID) REFERENCES STUDENT_RESUME(Resume_ID) ON DELETE SET NULL;

-- 5. ACADEMIC_VERIFICATION_REQUEST: anti-fraud gate for CGPA/backlogs
CREATE TABLE IF NOT EXISTS ACADEMIC_VERIFICATION_REQUEST (
    Request_ID INT AUTO_INCREMENT PRIMARY KEY,
    Student_ID INT NOT NULL,
    Current_CGPA DECIMAL(4,2) NOT NULL,
    Proposed_CGPA DECIMAL(4,2) NOT NULL,
    Current_Backlogs INT NOT NULL DEFAULT 0,
    Proposed_Backlogs INT NOT NULL DEFAULT 0,
    Proof_File_Path VARCHAR(255) NOT NULL,
    Status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending',
    Admin_Remarks VARCHAR(255) NULL,
    Reviewed_By INT NULL,
    Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    Reviewed_At TIMESTAMP NULL,

    FOREIGN KEY (Student_ID) REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 6. DIRECT_OFFER: student-submitted off-campus / direct offers
CREATE TABLE IF NOT EXISTS DIRECT_OFFER (
    Offer_ID INT AUTO_INCREMENT PRIMARY KEY,
    Student_ID INT NOT NULL,
    Company_Name VARCHAR(150) NOT NULL,
    Role VARCHAR(150) NOT NULL,
    Offer_Type ENUM('Internship', 'Full-Time') NOT NULL,
    Package_LPA DECIMAL(6,2) NULL,
    Stipend_Monthly INT NULL,
    Placement_Tier ENUM('Internship', 'Standard', 'Dream', 'Super Dream') NOT NULL,
    Offer_Letter_Path VARCHAR(255) NOT NULL,
    Status ENUM('Pending', 'Approved', 'Rejected') DEFAULT 'Pending',
    Admin_Remarks VARCHAR(255) NULL,
    Reviewed_By INT NULL,
    Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    Reviewed_At TIMESTAMP NULL,

    FOREIGN KEY (Student_ID) REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 7. NOTIFICATION: targeted & broadcast alerts
CREATE TABLE IF NOT EXISTS NOTIFICATION (
    Notification_ID INT AUTO_INCREMENT PRIMARY KEY,
    Target_Student_ID INT NULL,
    Target_Branch VARCHAR(50) NULL,
    Category ENUM('Drive', 'Verification', 'Interview', 'Offer', 'Broadcast') NOT NULL,
    Title VARCHAR(150) NOT NULL,
    Message TEXT NOT NULL,
    Is_Read BOOLEAN DEFAULT FALSE,
    Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (Target_Student_ID) REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 8. Refresh reporting view with Package_LPA, Placement_Tier & Resume_ID
CREATE OR REPLACE VIEW student_application_view AS
SELECT
    a.App_ID,
    s.Student_ID,
    s.USN,
    s.Name AS Student_Name,
    s.Dept AS Branch,
    s.Batch_Year,
    s.CGPA,
    s.Active_Backlogs,
    s.Highest_Offer_Tier,
    i.Internship_ID,
    i.Role AS Internship_Role,
    i.Job_Type,
    i.Package_LPA,
    i.Placement_Tier,
    c.Company_Name,
    a.Resume_ID,
    a.Status AS Application_Status,
    a.Resume_Match_Score,
    a.Apply_Date
FROM APPLICATION a
JOIN STUDENT s ON a.Student_ID = s.Student_ID
JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
JOIN COMPANY c ON i.Company_ID = c.Company_ID;
