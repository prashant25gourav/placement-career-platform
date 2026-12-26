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

// Single source of truth for standardized Offer Tiers
export const OFFER_TIER_CODES = {
  TIER_1: "TIER_1",
  TIER_2: "TIER_2",
  TIER_3: "TIER_3",
  INTERNSHIP: "Internship",
  NONE: "None",
};

export const FULL_TIME_TIERS = ["TIER_1", "TIER_2", "TIER_3"];

export const OFFER_TIER_LABELS = {
  TIER_1: "Tier 1 — Premier Offer",
  TIER_2: "Tier 2 — Standard Offer",
  TIER_3: "Tier 3 — Entry Offer",
  Internship: "Internship",
  None: "Unplaced",
};

export const OFFER_TIER_SHORT_LABELS = {
  TIER_1: "Tier 1",
  TIER_2: "Tier 2",
  TIER_3: "Tier 3",
  Internship: "Internship",
  None: "Unplaced",
};

export function formatTierLabel(tier, short = false) {
  if (!tier || tier === "None") return "Unplaced";
  if (short) return OFFER_TIER_SHORT_LABELS[tier] || String(tier);
  return OFFER_TIER_LABELS[tier] || String(tier);
}

export function isPremierTier(tier) {
  return tier === "TIER_1";
}

export function isPlacedTier(tier) {
  return FULL_TIME_TIERS.includes(tier);
}

export function classifyPreviewTier(jobType, lpa) {
  if (jobType === "Internship") return "Internship";
  const val = Number(lpa);
  if (!Number.isFinite(val) || lpa === "" || lpa === null || lpa === undefined) {
    return "TIER_3";
  }
  if (val < 6) return "TIER_3";
  if (val <= 12) return "TIER_2";
  return "TIER_1";
}
