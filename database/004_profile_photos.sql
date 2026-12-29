-- ================================================================
-- Migration 004: Profile Photos for Students & Admins
-- Target DB: placement_platform (MySQL 8.0)
-- Idempotent: safe to re-run without duplicate-column errors.
-- ================================================================

USE placement_platform;

-- STUDENT.Photo_Path
SET @col_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'STUDENT'
      AND COLUMN_NAME = 'Photo_Path'
);
SET @sql := IF(
    @col_exists = 0,
    'ALTER TABLE STUDENT ADD COLUMN Photo_Path VARCHAR(255) NULL AFTER Resume_File_Path',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- STUDENT.Photo_Updated_At (DATETIME(6) preserves microsecond version precision)
SET @col_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'STUDENT'
      AND COLUMN_NAME = 'Photo_Updated_At'
);
SET @sql := IF(
    @col_exists = 0,
    'ALTER TABLE STUDENT ADD COLUMN Photo_Updated_At DATETIME(6) NULL AFTER Photo_Path',
    'ALTER TABLE STUDENT MODIFY COLUMN Photo_Updated_At DATETIME(6) NULL AFTER Photo_Path'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- FACULTY.Photo_Path
SET @col_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'FACULTY'
      AND COLUMN_NAME = 'Photo_Path'
);
SET @sql := IF(
    @col_exists = 0,
    'ALTER TABLE FACULTY ADD COLUMN Photo_Path VARCHAR(255) NULL AFTER Is_Active',
    'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- FACULTY.Photo_Updated_At (DATETIME(6) preserves microsecond version precision)
SET @col_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'FACULTY'
      AND COLUMN_NAME = 'Photo_Updated_At'
);
SET @sql := IF(
    @col_exists = 0,
    'ALTER TABLE FACULTY ADD COLUMN Photo_Updated_At DATETIME(6) NULL AFTER Photo_Path',
    'ALTER TABLE FACULTY MODIFY COLUMN Photo_Updated_At DATETIME(6) NULL AFTER Photo_Path'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
