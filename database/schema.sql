-- ================================================================
-- Student Placement & Career Intelligence Platform (Option 3)
-- Relational Schema (MySQL 8.0)
-- Database: placement_platform
-- ================================================================

CREATE DATABASE IF NOT EXISTS placement_platform
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE placement_platform;

-- 1. STUDENT: academic profile, USN, backlogs, and resume metadata
CREATE TABLE STUDENT (
    Student_ID INT PRIMARY KEY AUTO_INCREMENT,
    USN VARCHAR(20) UNIQUE,
    Name VARCHAR(100) NOT NULL,
    Dept VARCHAR(50) NOT NULL,
    Semester TINYINT NULL,
    Email VARCHAR(100) NOT NULL UNIQUE,
    Phone VARCHAR(15),
    Skills TEXT,
    Resume_File_Path VARCHAR(255) NULL,
    Parsed_Skills TEXT NULL,
    CGPA DECIMAL(3,2),
    Active_Backlogs INT NOT NULL DEFAULT 0,
    Password VARCHAR(255),
    Updated_At TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT chk_student_backlogs CHECK (Active_Backlogs >= 0)
);

-- 2. COMPANY: registered recruiters & industry partners
CREATE TABLE COMPANY (
    Company_ID INT PRIMARY KEY AUTO_INCREMENT,
    Company_Name VARCHAR(100) NOT NULL,
    Industry VARCHAR(100) NULL,
    Location VARCHAR(100),
    Website VARCHAR(255) NULL,
    HR_Email VARCHAR(100) UNIQUE,
    Created_At TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. FACULTY: placement cell coordinators & administrators
CREATE TABLE FACULTY (
    Faculty_ID INT PRIMARY KEY AUTO_INCREMENT,
    Name VARCHAR(100) NOT NULL,
    Dept VARCHAR(50),
    Email VARCHAR(100) UNIQUE,
    Password VARCHAR(255)
);

-- 4. INTERNSHIP: recruitment drives & job/internship postings
--    (Table name preserved from baseline schema for backward compatibility.)
CREATE TABLE INTERNSHIP (
    Internship_ID INT PRIMARY KEY AUTO_INCREMENT,
    Company_ID INT,
    Role VARCHAR(100) NOT NULL,
    Job_Type ENUM('Internship', 'Full-Time', 'Both') NOT NULL DEFAULT 'Internship',
    Description TEXT NULL,
    Required_Skills TEXT NULL,
    Duration VARCHAR(50),
    Stipend DECIMAL(10,2),
    Min_CGPA DECIMAL(3,2) NOT NULL DEFAULT 0.00,
    Max_Backlogs INT NOT NULL DEFAULT 0,
    Allowed_Branches VARCHAR(255) NULL COMMENT 'Comma-separated e.g. CSE,ISE,AIML; NULL/ALL = all branches',
    Drive_Date DATE NULL,
    Deadline DATE NULL,
    Status ENUM('Open', 'Closed') NOT NULL DEFAULT 'Open',

    FOREIGN KEY (Company_ID)
    REFERENCES COMPANY(Company_ID)
);

-- 5. APPLICATION: 4-stage placement pipeline with duplicate guard & skill match
CREATE TABLE APPLICATION (
    App_ID INT PRIMARY KEY AUTO_INCREMENT,
    Student_ID INT,
    Internship_ID INT,
    Status VARCHAR(20) CHECK (
        Status IN ('Applied', 'Interview', 'Selected', 'Rejected')
    ),
    Apply_Date DATE,
    Resume_Match_Score DECIMAL(5,2) NULL,
    Missing_Skills TEXT NULL,
    Notes VARCHAR(255) NULL,

    UNIQUE KEY uq_student_drive (Student_ID, Internship_ID),

    FOREIGN KEY (Student_ID)
    REFERENCES STUDENT(Student_ID),

    FOREIGN KEY (Internship_ID)
    REFERENCES INTERNSHIP(Internship_ID)
);

-- 6. REPORT: internship/placement completion reports (stored in MongoDB GridFS)
CREATE TABLE REPORT (
    Report_ID INT PRIMARY KEY AUTO_INCREMENT,
    Student_ID INT,
    Faculty_ID INT,
    File_Path VARCHAR(255),
    Submission_Date DATE,

    FOREIGN KEY (Student_ID)
    REFERENCES STUDENT(Student_ID),

    FOREIGN KEY (Faculty_ID)
    REFERENCES FACULTY(Faculty_ID)
);

-- 7. DRIVE_ELIGIBILITY: cached output of services/eligibility.py
CREATE TABLE DRIVE_ELIGIBILITY (
    Eligibility_ID INT PRIMARY KEY AUTO_INCREMENT,
    Internship_ID INT NOT NULL,
    Student_ID INT NOT NULL,
    Is_Eligible BOOLEAN NOT NULL,
    Reasons TEXT NULL COMMENT 'JSON array of failure reasons when ineligible',
    Evaluated_At TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    UNIQUE KEY uq_drive_student_elig (Internship_ID, Student_ID),

    FOREIGN KEY (Internship_ID)
    REFERENCES INTERNSHIP(Internship_ID) ON DELETE CASCADE,

    FOREIGN KEY (Student_ID)
    REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- 8. INTERVIEW_SLOT: deterministic schedule output of services/slot_allocator.py
CREATE TABLE INTERVIEW_SLOT (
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

    FOREIGN KEY (App_ID)
    REFERENCES APPLICATION(App_ID) ON DELETE CASCADE,

    FOREIGN KEY (Internship_ID)
    REFERENCES INTERNSHIP(Internship_ID) ON DELETE CASCADE,

    FOREIGN KEY (Student_ID)
    REFERENCES STUDENT(Student_ID) ON DELETE CASCADE
);

-- ================================================================
-- VIEW: student_application_view
-- Joined reporting view for admin dashboards and CSV/PDF exports.
-- ================================================================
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

-- ================================================================
-- TRIGGERS: enforce CGPA (0-10) and non-negative backlogs at DB layer
-- ================================================================
DELIMITER $$
CREATE TRIGGER prevent_invalid_cgpa
BEFORE INSERT ON STUDENT
FOR EACH ROW
BEGIN
    IF NEW.CGPA IS NOT NULL AND (NEW.CGPA < 0 OR NEW.CGPA > 10) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Invalid CGPA value';
    END IF;
    IF NEW.Active_Backlogs IS NOT NULL AND NEW.Active_Backlogs < 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Active backlogs cannot be negative';
    END IF;
END$$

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
