export const ALLOWED_BRANCHES = [
  "CSE",
  "CY",
  "AIML",
  "DS",
  "ECE",
  "EEE",
  "MECH",
  "CIVIL",
];

export const ADMIN_DEPARTMENTS = [...ALLOWED_BRANCHES, "TPO"];

export const USN_REGEX = /^1RN\d{2}[A-Z]{2}\d{3}$/;

export const RNSIT_EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@rnsit\.ac\.in$/i;
