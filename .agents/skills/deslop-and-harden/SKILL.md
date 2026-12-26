---
name: deslop-and-harden
description: Use when auditing, refactoring, or polishing the RNSIT Placement & Career Intelligence Platform before final submission to remove AI-generated boilerplate and harden production quality.
---

# De-Slop and Harden Checklist

Before marking any UI screen or feature complete, audit and fix every item below without breaking existing backend API contracts or business logic:

1. **Design System & Visual Precision (`docs/planning/UI_DESIGN_SYSTEM.md`):**
   - Enforce the Warm Editorial Dark palette (`#141413` canvas, `#191918` shell, `#1F1F1D` surface, `#262624` elevated, `#2E2E2B` hairline borders, `#D97757` terracotta accent, `#FAF9F5`/`#141413` primary CTAs).
   - Enforce typography: `Newsreader` (weight 500) for headings, `Inter` (`16px` base, `14px` compact controls, strict `12px` minimum floor), `JetBrains Mono` (`tabular-nums`) for USNs, CGPA, backlogs, LPA, match %, dates, and slot times.
   - Remove generic AI tells: purple/blue/cyan gradients, glassmorphism, neon shadows, `rounded-2xl`/`3xl` bubble cards, rainbow KPI cards, emojis, and buzzwords ("elevate", "seamless", "unlock", "supercharge", "AI-powered").
   - Replace fluff with direct, factual institutional copy.

2. **State, Validation & Edge Cases:**
   - Every async fetch must have clean loading, empty, and actionable error states (surfacing exact `403`/`409` server messages cleanly).
   - Validate all forms on both client and server (VTU USN regex `^1RN\d{2}[A-Z]{2}\d{3}$`, `@rnsit.ac.in` domain normalized lowercase, canonical branch list without `ISE`).
   - Add confirmation dialogs before destructive actions (deleting companies, drives, resumes, or interview slots).

3. **Code Hygiene & Repo Cleanliness:**
   - Remove dead code, unused imports/components, `console.log` statements, hardcoded localhost/production URLs, and any legacy project or external portal references.
   - Keep `.agents/` and `.taste-skill/` excluded via `.gitignore`.

4. **Accessibility & Responsiveness:**
   - Verify keyboard focus states, semantic headings/buttons, `alt` attributes, readable Recharts tooltips, and clean layout integrity at `1440px`, `768px`, and `390px` viewports (no clipped badges or horizontal table overflow).

5. **Verification Before Completion:**
   - Run `python -m py_compile` on backend Python files.
   - Run `npm run build` in `frontend/` and confirm exit code `0`.
   - Confirm `backend/scripts/e2e_verify.py` still passes `8/8` flows if any backend or API-integration code changed.
   - Confirm zero browser console errors on Student and Admin flows.