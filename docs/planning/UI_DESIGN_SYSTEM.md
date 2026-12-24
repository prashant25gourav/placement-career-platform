# UI DESIGN SYSTEM & ANTI-SLOP STANDARD
**Project:** RNSIT Placement & Career Intelligence Platform  
**Design Direction:** Hand-Crafted Institutional Web Application (Editorial / Technical Precision)  
**Core Mandate:** Every screen must look like a real, thoughtfully engineered college placement portal—never a generic AI-generated template.

---

## 1. Strict Anti-Slop Rules (Zero Tolerance)
The frontend agent MUST NEVER use any of the following:
1. **No AI-template gradients or glow effects:** No purple/indigo-to-cyan gradients, no neon drop shadows, no glassmorphism (`backdrop-blur` cards), no glowing borders, no decorative background blobs.
2. **No generic default Tailwind SaaS styling:** Do not use `indigo-600` / `violet-600` as the primary brand color, do not use `rounded-2xl`/`rounded-3xl` bubble cards, and do not stack `shadow-lg` / `shadow-xl` on cards.
3. **No rainbow KPI cards:** Never give each dashboard stat card a different pastel gradient background or giant colored icon circle.
4. **No emojis or hype microcopy:** Zero emojis (`🚀`, `✨`, `🎉`, `🔥`) in buttons, headings, tabs, or empty states. Zero marketing fluff ("Supercharge your career!", "AI-Powered Insights!", "Oops! Nothing here yet!").
5. **No fake data or placeholder lorem ipsum:** Every number, badge, and chart must bind directly to real API responses or show a clean empty state.

---

## 2. Color System (Restrained Institutional Palette)
Configure these exact CSS variables / Tailwind tokens in `frontend/src/index.css`:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F6F7F9` | Main page canvas (warm institutional off-white) |
| `--bg-surface` | `#FFFFFF` | Cards, tables, drawers, modals, sidebar |
| `--bg-subtle` | `#EEF2F6` | Table headers, hover rows, active sidebar item fill |
| `--border-default` | `#DDE2E9` | 1px hairline borders on all cards, tables, and inputs |
| `--border-strong` | `#C5CED8` | Focused inputs, button outlines |
| `--text-primary` | `#111827` | Headings, primary table values |
| `--text-secondary` | `#475569` | Body copy, descriptions, table subtitles |
| `--text-muted` | `#64748B` | Captions, timestamps, column headers |
| `--brand-primary` | `#1B365D` | RNSIT Institutional Navy (primary buttons, active indicators, key headers) |
| `--brand-hover` | `#132744` | Primary button hover state |
| `--brand-accent` | `#8C2D19` | Muted Terracotta / Academic Rust (used sparingly for secondary highlights or tier accents) |

### Semantic Status Badges (1px bordered, low-saturation)
- **Verified / Eligible / Selected:** Text `#166534` | Fill `#F0FDF4` | Border `#BBF7D0`
- **Pending / Outdated / Warning:** Text `#92400E` | Fill `#FFFBEB` | Border `#FDE68A`
- **Rejected / Ineligible / Blocked:** Text `#991B1B` | Fill `#FEF2F2` | Border `#FECACA`
- **Placement Tiers:**
  - `Super Dream`: Text `#1B365D` | Fill `#E8EEF5` | Border `#BFD0E4`
  - `Dream`: Text `#0F5132` | Fill `#EDF7F1` | Border `#B7DFC7`
  - `Standard`: Text `#334155` | Fill `#F1F5F9` | Border `#CBD5E1`
  - `Internship`: Text `#7C2D12` | Fill `#FFF7ED` | Border `#FED7AA`

---

## 3. Typography (Google Fonts in `index.html`)
Load **`IBM Plex Sans`** (400, 500, 600, 700) and **`IBM Plex Mono`** (400, 500, 600).
- **UI & Body Font:** `'IBM Plex Sans', system-ui, -apple-system, sans-serif`
- **Monospace Font (Mandatory for Structured Data):** `'IBM Plex Mono', ui-monospace, monospace` with `font-variant-numeric: tabular-nums;`
  - Always use monospace for: **USNs** (`1RN24CY034`), **CGPA** (`9.15`), **Backlogs**, **Packages/Stipends** (`₹12.50 LPA`), **Match Percentages** (`82%`), **Dates & Interview Slot Times** (`10:00 – 10:30`).
- **Type Scale:**
  - Page Title: `20px` (`text-xl`), `font-semibold`, tracking `-0.01em`
  - Section Heading: `15px` (`text-[15px]`), `font-semibold`
  - Table Header: `11px`, `uppercase`, `tracking-wider`, `font-semibold`, `#64748B`
  - Body / Table Cell: `13.5px`–`14px`, `#111827`

---

## 4. Layout, Geometry & Component Patterns
1. **Shell:**
   - Fixed left sidebar (`232px` on desktop, slide-over drawer on mobile) on `#FFFFFF` with a 1px right border (`#DDE2E9`).
   - Active nav item: `#EEF2F6` background, `#1B365D` text (`font-medium`), and a crisp `3px` solid `#1B365D` left accent bar.
   - Top bar (`56px` height): `#FFFFFF` with 1px bottom border (`#DDE2E9`), breadcrumb/page title on the left, Notification Bell (with numeric count badge if unread > 0) and User Menu on the right.
2. **Borders & Radius:**
   - Cards / Panels: `border: 1px solid #DDE2E9`, `border-radius: 8px`, `box-shadow: none` (flat, crisp elevation).
   - Buttons / Inputs / Badges: `border-radius: 6px`.
3. **Tables & Lists (Prefer Structured Density):**
   - Use clean horizontal-row tables with subtle row hover (`#F8FAFC`), left-aligned text, right-aligned numeric/monospace columns, and explicit action buttons (`Review`, `Approve`, `Download PDF`) rather than hidden 3-dot menus where space permits.
4. **Icons (`lucide-react`):**
   - Consistent `16px`–`18px` size, `strokeWidth={1.75}`, monochrome `#475569` (or `#1B365D` when active). Never place icons inside giant colored circles.
5. **Charts (`recharts`):**
   - Muted, cohesive chart palette: `#1B365D` (Primary Navy), `#4A6FA5` (Steel Blue), `#8C2D19` (Terracotta), `#2E7D5B` (Forest), `#94A3B8` (Slate).
   - Clean horizontal dashed gridlines (`#E2E8F0`), no heavy borders, crisp white tooltip box with 1px `#DDE2E9` border.

---

## 5. Copywriting & Wording Guidelines
Write like a real university Training & Placement Office (TPO) portal—concise, factual, and direct:

| Avoid (AI Slop) | Use Instead (Hand-Crafted Institutional) |
| :--- | :--- |
| "Welcome back, Prashant! Ready to ace your placements?" | "Placement Overview — Prashant Gourav (1RN24CY034)" |
| "AI-Powered Skill Gap Analyzer ✨" | "Skill Match & Missing Requirements" |
| "Oops! Looks like there are no opportunities yet 🚀" | "No active drives match your current filters." |
| "Supercharge your profile!" | "Profile Readiness: 85% — Upload a verified resume to reach 100%." |
| "Something went wrong! Please try again later." | "Application blocked: A verified resume is required before applying." |
| "Awesome! Your request was submitted!" | "Academic verification request submitted for TPO review." |
