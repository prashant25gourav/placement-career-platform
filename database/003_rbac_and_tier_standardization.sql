-- ================================================================
-- Migration 003: Two-Tier Admin RBAC & Offer Tier Standardization
-- Target DB: placement_platform (MySQL 8.0)
-- ================================================================

USE placement_platform;

-- 1. Two-tier Admin RBAC columns on FACULTY
ALTER TABLE FACULTY
    ADD COLUMN Admin_Role ENUM('SUPER_ADMIN', 'COORDINATOR') NOT NULL DEFAULT 'COORDINATOR' AFTER Password,
    ADD COLUMN Assigned_Branches VARCHAR(255) NULL COMMENT 'Comma-separated branches e.g. CSE,CY, or ALL for SUPER_ADMIN' AFTER Admin_Role,
    ADD COLUMN Is_Active BOOLEAN NOT NULL DEFAULT TRUE AFTER Assigned_Branches;

-- 2. Audit / lock metadata columns on STUDENT_RESUME and APPLICATION
ALTER TABLE STUDENT_RESUME
    ADD COLUMN Reviewed_By INT NULL AFTER Admin_Remarks;

ALTER TABLE APPLICATION
    ADD COLUMN Reviewed_By INT NULL AFTER Notes,
    ADD COLUMN Reviewed_At TIMESTAMP NULL AFTER Reviewed_By;

-- 3. Standardize Offer Tier ENUMs safely (widen -> migrate -> narrow)
ALTER TABLE STUDENT
    MODIFY COLUMN Highest_Offer_Tier ENUM('None', 'Standard', 'Dream', 'Super Dream', 'TIER_3', 'TIER_2', 'TIER_1') DEFAULT 'None';

ALTER TABLE INTERNSHIP
    MODIFY COLUMN Placement_Tier ENUM('Internship', 'Standard', 'Dream', 'Super Dream', 'TIER_3', 'TIER_2', 'TIER_1') DEFAULT 'Internship';

ALTER TABLE DIRECT_OFFER
    MODIFY COLUMN Placement_Tier ENUM('Internship', 'Standard', 'Dream', 'Super Dream', 'TIER_3', 'TIER_2', 'TIER_1') NOT NULL;

UPDATE STUDENT SET Highest_Offer_Tier = 'TIER_1' WHERE Highest_Offer_Tier = 'Super Dream';
UPDATE STUDENT SET Highest_Offer_Tier = 'TIER_2' WHERE Highest_Offer_Tier = 'Dream';
UPDATE STUDENT SET Highest_Offer_Tier = 'TIER_3' WHERE Highest_Offer_Tier = 'Standard';

UPDATE INTERNSHIP SET Placement_Tier = 'TIER_1' WHERE Placement_Tier = 'Super Dream';
UPDATE INTERNSHIP SET Placement_Tier = 'TIER_2' WHERE Placement_Tier = 'Dream';
UPDATE INTERNSHIP SET Placement_Tier = 'TIER_3' WHERE Placement_Tier = 'Standard';

UPDATE DIRECT_OFFER SET Placement_Tier = 'TIER_1' WHERE Placement_Tier = 'Super Dream';
UPDATE DIRECT_OFFER SET Placement_Tier = 'TIER_2' WHERE Placement_Tier = 'Dream';
UPDATE DIRECT_OFFER SET Placement_Tier = 'TIER_3' WHERE Placement_Tier = 'Standard';

ALTER TABLE STUDENT
    MODIFY COLUMN Highest_Offer_Tier ENUM('None', 'TIER_3', 'TIER_2', 'TIER_1') DEFAULT 'None';

ALTER TABLE INTERNSHIP
    MODIFY COLUMN Placement_Tier ENUM('Internship', 'TIER_3', 'TIER_2', 'TIER_1') DEFAULT 'Internship';

ALTER TABLE DIRECT_OFFER
    MODIFY COLUMN Placement_Tier ENUM('Internship', 'TIER_3', 'TIER_2', 'TIER_1') NOT NULL;

-- 4. Update seeded faculty accounts into SUPER_ADMIN and branch-scoped COORDINATORs
UPDATE FACULTY
SET Admin_Role = 'SUPER_ADMIN', Assigned_Branches = 'ALL', Is_Active = TRUE
WHERE LOWER(Email) = 'ramesh.kumar@rnsit.ac.in';

UPDATE FACULTY
SET Admin_Role = 'COORDINATOR', Assigned_Branches = 'CY,CSE', Is_Active = TRUE
WHERE LOWER(Email) = 'kavitha.rao@rnsit.ac.in';

UPDATE FACULTY
SET Admin_Role = 'COORDINATOR', Assigned_Branches = 'ECE,EEE', Is_Active = TRUE
WHERE LOWER(Email) = 'srinivas.murthy@rnsit.ac.in';

UPDATE FACULTY
SET Admin_Role = 'COORDINATOR', Assigned_Branches = 'AIML,DS', Is_Active = TRUE
WHERE LOWER(Email) = 'meena.iyer@rnsit.ac.in';

-- Ensure any remaining faculty rows default cleanly to their Dept
UPDATE FACULTY
SET Assigned_Branches = COALESCE(NULLIF(Dept, ''), 'CSE')
WHERE Admin_Role = 'COORDINATOR' AND (Assigned_Branches IS NULL OR Assigned_Branches = '');

-- 5. Refresh notification text referencing legacy tier labels
UPDATE NOTIFICATION
SET Title = REPLACE(REPLACE(REPLACE(Title, 'Super Dream', 'Tier 1 — Premier Offer'), 'Dream', 'Tier 2 — Standard Offer'), 'Standard Tier', 'Tier 3 — Entry Offer'),
    Message = REPLACE(REPLACE(REPLACE(Message, 'Super Dream', 'Tier 1 — Premier Offer'), 'Dream', 'Tier 2 — Standard Offer'), 'Standard tier', 'Tier 3 — Entry Offer');
