-- ================================================================
-- Incremental Migration 001: Baseline 6-table schema -> Option 3
-- Non-breaking: keeps all existing tables, columns, and FKs intact.
-- Run this ONLY if upgrading an existing baseline database.
-- For a fresh install, use database/schema.sql directly.
-- ================================================================

USE placement_platform;

-- 1. STUDENT: add USN, active backlogs, semester, resume metadata
ALTER TABLE STUDENT
    ADD COLUMN USN VARCHAR(20) UNIQUE AFTER Student_ID,
    ADD COLUMN Semester TINYINT NULL AFTER Dept,
    ADD COLUMN Resume_File_Path VARCHAR(255) NULL AFTER Skills,
    ADD COLUMN Parsed_Skills TEXT NULL AFTER Resume_File_Path,
    ADD COLUMN Active_Backlogs INT NOT NULL DEFAULT 0 AFTER CGPA,
    ADD COLUMN Updated_At TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP;

ALTER TABLE STUDENT
    ADD CONSTRAINT chk_student_backlogs CHECK (Active_Backlogs >= 0);

-- 2. COMPANY: add industry, website, registration timestamp
ALTER TABLE COMPANY
    ADD COLUMN Industry VARCHAR(100) NULL AFTER Company_Name,
    ADD COLUMN Website VARCHAR(255) NULL AFTER Location,
    ADD COLUMN Created_At TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP;

-- 3. INTERNSHIP: add drive type, description, required skills, eligibility criteria
ALTER TABLE INTERNSHIP
    ADD COLUMN Job_Type ENUM('Internship', 'Full-Time', 'Both') NOT NULL DEFAULT 'Internship' AFTER Role,
    ADD COLUMN Description TEXT NULL AFTER Job_Type,
    ADD COLUMN Required_Skills TEXT NULL AFTER Description,
    ADD COLUMN Min_CGPA DECIMAL(3,2) NOT NULL DEFAULT 0.00 AFTER Stipend,
    ADD COLUMN Max_Backlogs INT NOT NULL DEFAULT 0 AFTER Min_CGPA,
    ADD COLUMN Allowed_Branches VARCHAR(255) NULL COMMENT 'Comma-separated e.g. CSE,ISE,AIML (NULL or ALL = all branches)' AFTER Max_Backlogs,
    ADD COLUMN Drive_Date DATE NULL AFTER Allowed_Branches,
    ADD COLUMN Deadline DATE NULL AFTER Drive_Date,
    ADD COLUMN Status ENUM('Open', 'Closed') NOT NULL DEFAULT 'Open' AFTER Deadline;

-- 4. APPLICATION: add skill-match metadata & DB-level duplicate protection
ALTER TABLE APPLICATION
    ADD COLUMN Resume_Match_Score DECIMAL(5,2) NULL AFTER Apply_Date,
    ADD COLUMN Missing_Skills TEXT NULL AFTER Resume_Match_Score,
    ADD COLUMN Notes VARCHAR(255) NULL AFTER Missing_Skills,
    ADD UNIQUE KEY uq_student_drive (Student_ID, Internship_ID);

-- 5. DRIVE_ELIGIBILITY: stores output of services/eligibility.py
CREATE TABLE IF NOT EXISTS DRIVE_ELIGIBILITY (
    Eligibility_ID INT PRIMARY KEY AUTO_INCREMENT,
    Internship_ID INT NOT NULL,
    Student_ID INT NOT NULL,
    Is_Eligible BOOLEAN NOT NULL,
    Reasons TEXT NULL COMMENT 'JSON array of failure reasons when ineligible',
    Evaluated_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_drive_student_elig (Internship_ID, Student_ID),
    FOREIGN KEY (Internship_ID) REFERENCES INTERNSHIP(Internship_ID) ON DELETE CASCADE,
    FOREIGN KEY (Student_ID) REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 6. INTERVIEW_SLOT: stores output of services/slot_allocator.py
CREATE TABLE IF NOT EXISTS INTERVIEW_SLOT (
    Slot_ID INT PRIMARY KEY AUTO_INCREMENT,
    App_ID INT NOT NULL,
    Internship_ID INT NOT NULL,
    Student_ID INT NOT NULL,
    Round_Type ENUM('Assessment', 'Technical', 'HR') NOT NULL DEFAULT 'Technical',
    Panel_Name VARCHAR(50) NOT NULL DEFAULT 'Panel A',
    Start_Time DATETIME NOT NULL,
    End_Time DATETIME NOT NULL,
    Location_Or_Link VARCHAR(255) NULL,
    Created_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    UNIQUE KEY uq_app_round (App_ID, Round_Type),
    UNIQUE KEY uq_panel_time (Panel_Name, Start_Time),
    FOREIGN KEY (App_ID) REFERENCES APPLICATION(App_ID) ON DELETE CASCADE,
    FOREIGN KEY (Internship_ID) REFERENCES INTERNSHIP(Internship_ID) ON DELETE CASCADE,
    FOREIGN KEY (Student_ID) REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 7. Refresh reporting view with USN, branch, and skill match score
CREATE OR REPLACE VIEW student_application_view AS
SELECT
    a.App_ID,
    s.Student_ID,
    s.USN,
    s.Name AS Student_Name,
    s.Dept AS Branch,
    s.CGPA,
    s.Active_Backlogs,
    i.Internship_ID,
    i.Role AS Internship_Role,
    i.Job_Type,
    c.Company_Name,
    a.Status AS Application_Status,
    a.Resume_Match_Score,
    a.Apply_Date
FROM APPLICATION a
JOIN STUDENT s ON a.Student_ID = s.Student_ID
JOIN INTERNSHIP i ON a.Internship_ID = i.Internship_ID
JOIN COMPANY c ON i.Company_ID = c.Company_ID;

-- 8. Guard updates to CGPA and Active_Backlogs
DELIMITER $$
CREATE TRIGGER prevent_invalid_cgpa_update
BEFORE UPDATE ON STUDENT
FOR EACH ROW
BEGIN
    IF NEW.CGPA IS NOT NULL AND (NEW.CGPA < 0 OR NEW.CGPA > 10) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid CGPA value';
    END IF;
    IF NEW.Active_Backlogs IS NOT NULL AND NEW.Active_Backlogs < 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Active backlogs cannot be negative';
    END IF;
END$$
DELIMITER ;
