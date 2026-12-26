# UI DESIGN SYSTEM & ANTI-SLOP STANDARD
**Project:** RNSIT Placement & Career Intelligence Platform  
**Design Direction:** Warm Editorial Dark (Calm Charcoal, Serif Display Headings, Hairline Precision)  
**Status:** LOCKED — Single source of truth for all frontend surfaces, typography, badges, and charts.

---

## 1. Strict Anti-Slop Rules (Zero Tolerance)
1. **No AI-template gradients or glow effects:** Zero purple/cyan/indigo gradients, zero glassmorphism (`backdrop-blur`), zero neon drop shadows, zero glowing borders, zero decorative background blobs.
2. **No cold pure black or blue-gray dark mode:** Never use `#000000`, `#09090B`, or `#0F172A` as primary app surfaces. Always use the warm charcoal scale below.
3. **No rainbow KPI cards:** Keep every stat card on `#1F1F1D` with a `1px solid #2E2E2B` border; convey hierarchy via typography and restrained accent color.
4. **No emojis or hype microcopy:** Zero emojis anywhere in buttons, headings, tabs, or empty states. Keep copy factual, concise, and institutional.
5. **No fake data:** Every number, badge, and chart binds directly to real API responses or displays a clean empty state.

---

## 2. Color System (Warm Editorial Dark Palette)
Configured in `frontend/src/index.css`:

| Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#141413` | Main app canvas |
| `--bg-sidebar` | `#191918` | Left sidebar & top bar |
| `--bg-surface` | `#1F1F1D` | Cards, tables, modals, drawers |
| `--bg-elevated` | `#262624` | Table headers, hover rows, input backgrounds, secondary buttons |
| `--border-default` | `#2E2E2B` | 1px hairline borders on cards, tables, dividers |
| `--border-strong` | `#3F3F3B` | Focused inputs, active dividers, tooltips |
| `--text-primary` | `#F5F4EF` | Warm parchment off-white (headings, primary values) |
| `--text-secondary` | `#B4B2A8` | Body copy, descriptions, table subtitles |
| `--text-muted` | `#95938A` | Column headers, captions, placeholders, timestamps (WCAG AA on all dark surfaces) |
| `--brand-primary` | `#FAF9F5` (text `#141413`) | High-contrast warm-white primary CTA buttons |
| `--brand-primary-hover` | `#EAE8E1` | Primary button hover state |
| `--brand-terracotta` | `#D97757` (hover `#C66647`) | Active sidebar left bar (`3px`), focus rings, key chart/ring accents |

### Dark-Adapted Semantic Status Badges (1px hairline border, translucent fill)
- **Verified / Eligible / Selected:** Text `#86EFAC` | Fill `rgba(34, 197, 94, 0.12)` | Border `rgba(34, 197, 94, 0.28)`
- **Pending / Outdated / Warning:** Text `#FCD34D` | Fill `rgba(245, 158, 11, 0.12)` | Border `rgba(245, 158, 11, 0.28)`
- **Rejected / Ineligible / Blocked:** Text `#FCA5A5` | Fill `rgba(239, 68, 68, 0.12)` | Border `rgba(239, 68, 68, 0.28)`
- **Placement Tiers:**
  - `Super Dream`: Text `#E8B4A0` | Fill `rgba(217, 119, 87, 0.15)` | Border `rgba(217, 119, 87, 0.35)`
  - `Dream`: Text `#93C5FD` | Fill `rgba(59, 130, 246, 0.13)` | Border `rgba(59, 130, 246, 0.30)`
  - `Standard`: Text `#D4D3CC` | Fill `rgba(255, 255, 255, 0.06)` | Border `#3F3F3B`
  - `Internship`: Text `#FDE68A` | Fill `rgba(234, 179, 8, 0.12)` | Border `rgba(234, 179, 8, 0.28)`

---

## 3. Typography (Google Fonts in `frontend/index.html`)
- **Editorial Serif (Page Titles, Section Headings & Brand Wordmark):** `'Newsreader', Georgia, serif` (weights `400`, `500`, `600`; italic `400`/`500`)
- **Functional UI Sans (Buttons, Labels, Navigation, Body):** `'Inter', system-ui, -apple-system, sans-serif` (weights `400`, `500`, `600`)
- **Technical Data Monospace (`tabular-nums`):** `'JetBrains Mono', ui-monospace, monospace` (weights `400`, `500`, `600`)
  - Mandatory for: USNs, CGPA, backlogs, packages/stipends, match %, dates, and interview slot times.

### Strict Type Scale & `12px` Floor
| Role | Family | Size | Weight | Line-Height / Tracking |
| :--- | :--- | :--- | :--- | :--- |
| **Page Title (`h1`)** | `Newsreader` | `28px–36px` (`1.75rem–2.25rem`) | `500` (never `700`) | `1.15` / `-0.015em` |
| **Section Heading (`h2`, `h3`)** | `Newsreader` | `20px–24px` (`1.25rem–1.5rem`) | `500` (max `600`) | `1.25` |
| **Base Body / Reading** | `Inter` | `16px` (`1rem`) | `400` | `1.55` |
| **UI Controls & Table Rows** | `Inter` | `14px` (`0.875rem`) | `400`–`500` | `1.5` |
| **Micro Labels, Headers, Badges** | `Inter` | `12px` (`0.75rem` **strict floor**) | `500` | `+0.03em` (`0.02em–0.05em`) |
| **Structured Data** | `JetBrains Mono` | `12px–14px` | `400`–`600` | `tabular-nums` |

---

## 4. Shell, Geometry & Native Controls
1. **Shell:** Fixed `232px` left sidebar (`#191918`, `1px solid #2E2E2B` right border; slide-over drawer on mobile) + `64px` sticky top bar (`#191918`, `1px solid #2E2E2B` bottom border).
2. **Active Nav Item:** `#262624` fill, `#F5F4EF` text, `3px solid #D97757` left accent bar.
3. **Native Controls:** Set `color-scheme: dark;` on `:root` so `<select>`, `<option>`, `<input type="date">`, `<input type="time">`, and scrollbars match the warm charcoal theme.
4. **Borders & Radius:** Cards/panels `1px solid #2E2E2B`, `border-radius: 8px`, flat elevation. Inputs/buttons/badges `border-radius: 6px` (`10px` on Login floating card).
5. **Recharts Dark Palette:**
   - Series: `#D97757` (Warm Terracotta), `#7BA3C9` (Muted Steel Blue), `#73B391` (Muted Sage), `#D4A857` (Warm Ochre), `#9A9890` (Warm Slate).
   - Gridlines: `stroke="#2A2A27"` (`strokeDasharray="3 3"`).
   - Axis ticks: `fill="#95938A"`, `fontSize={12}`.
   - Tooltip: `backgroundColor: "#1F1F1D"`, `border: "1px solid #3F3F3B"`, `borderRadius: "8px"`, `color: "#F5F4EF"`.
   - Skill-Gap Radial Ring: track `#2E2E2B`, active arc `#D97757` (`#86EFAC` when ≥ 75%).
