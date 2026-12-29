# Deployment Guide: GHCR + Microsoft Azure for Students

This guide deploys the **RNSIT Placement & Career Intelligence Platform** using GitHub Container Registry (GHCR), Azure Database for MySQL Flexible Server, MongoDB Atlas, and two Azure Container Apps inside one environment (optimized for Azure for Students credits).

---

## 1. Architecture Overview

| Component | Service | Port / Notes |
| :--- | :--- | :--- |
| **Container Registry** | GHCR (`ghcr.io/<owner>/<repo>-backend`, `ghcr.io/<owner>/<repo>-frontend`) | Built and pushed by `.github/workflows/publish-ghcr.yml` (`latest` and `sha-<short>` tags). |
| **Backend API** | Azure Container App (`placement-api`) | Target port `5000`, Gunicorn (`--workers 2 --threads 1`), HTTP probe `GET /health`. |
| **Frontend Web** | Azure Container App (`placement-web`) | Target port `80`, Nginx Alpine SPA server, HTTP probe `GET /healthz`. |
| **Relational DB** | Azure Database for MySQL Flexible Server (`8.0`) | TLS enforced by default; set `DB_SSL_MODE=REQUIRED` (or `VERIFY_CA`/`VERIFY_IDENTITY` with `DB_SSL_CA`). |
| **Document / File Store** | MongoDB Atlas (M0 free cluster) | Stores immutable audit logs and GridFS PDFs/profile photos so uploads persist across container restarts. |

---

## 2. Provision Databases (One-Time)

### A. Azure Database for MySQL Flexible Server
1. Create a **Flexible Server** (Burstable `B1ms`, MySQL `8.0`, smallest storage tier to conserve Student credits).
2. Under **Networking**, allow Azure services to access the server (and temporarily add your IP if seeding from your laptop).
3. Create database `placement_platform` with `utf8mb4` / `utf8mb4_unicode_ci`.
4. Run the schema, migrations (if upgrading an existing DB), and synthetic seed data once against the Azure host:
   - Fresh DB: apply `database/schema.sql`, then `database/sample_data.sql` (via `python database/azure_setup_db.py` with `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME=placement_platform`, and `DB_SSL_MODE=REQUIRED` set in your shell).
   - Upgrading an older DB: apply `database/migrations/001_option3_upgrade.sql`, `database/002_verification_and_intelligence.sql`, `database/003_rbac_and_tier_standardization.sql`, and `database/004_profile_photos.sql` in order.
   - Remove your temporary laptop firewall rule after seeding finishes.
   - Change any default seeded admin passwords immediately after first login (or replace the password hashes before running `sample_data.sql` in production).

### B. MongoDB Atlas
1. Create or reuse an **M0** cluster and database `placement_platform`.
2. Add a database user with read/write access on `placement_platform`.
3. Under **Network Access**, allow connections from your Azure Container Apps egress IPs (or `0.0.0.0/0` only if using strong credentials on a free student sandbox).
4. Copy the `mongodb+srv://...` connection string for `MONGO_URI`.

---

## 3. Publish Container Images to GHCR

1. Push to `main`. `.github/workflows/publish-ghcr.yml` runs automatically:
   - Job `verify`: compiles backend Python, scans for em-dash characters, runs `npm ci && npm run build` in `frontend/`.
   - Job `publish`: builds and pushes both images to GHCR:
     - `ghcr.io/<owner>/<repo>-backend:latest`
     - `ghcr.io/<owner>/<repo>-frontend:latest`
2. In GitHub **Packages**, set both packages to **Public** (simplest pull for Azure Container Apps), or keep them **Private** and create a classic PAT with `read:packages` scope to enter as the GHCR registry credential in Azure.
3. Add a GitHub Repository Variable under **Settings > Secrets and variables > Actions > Variables**:
   - `VITE_API_BASE_URL` = your live backend Container App HTTPS URL (set right after Step 4A below).

---

## 4. Deploy Azure Container Apps

Create one **Container Apps Environment** (Consumption profile) in a nearby region (such as `Central India` or `Southeast Asia`).

### A. Backend Container App (`placement-api`)
- **Image:** `ghcr.io/<owner>/<repo>-backend:latest`
- **Ingress:** Enabled, External, Target port `5000` (HTTPS only).
- **Scale:** Min replicas `0` (scale-to-zero saves Student credits), Max replicas `2`.
- **Health probe:** HTTP `GET /health` on port `5000`.
- **Secrets & Environment Variables:**
  - `FLASK_DEBUG` = `False`
  - `DB_HOST` = `<server>.mysql.database.azure.com`
  - `DB_PORT` = `3306`
  - `DB_USER` = `<mysql-admin-user>`
  - `DB_PASSWORD` = *(secret)*
  - `DB_NAME` = `placement_platform`
  - `DB_SSL_MODE` = `REQUIRED` *(or `VERIFY_CA` / `VERIFY_IDENTITY` with `DB_SSL_CA` pointing to a mounted CA PEM)*
  - `DB_POOL_SIZE` = `4` *(keeps `workers(2) * pool(4) = 8` connections per replica, well within `B1ms` limits)*
  - `MONGO_URI` = *(secret)*
  - `MONGO_DB_NAME` = `placement_platform`
  - `MONGO_ACTIVITY_COLLECTION` = `activity_logs`
  - `AUTH_SECRET` = *(secret, 32+ random characters; server refuses to start without it)*
  - `ADMIN_PASSWORD` = *(secret, strong password for optional `/auth/token` fallback)*
  - `FILE_ENCRYPTION_KEY` = *(secret, generated via `Fernet.generate_key()`)*
  - `CORS_ORIGINS` = `https://<frontend-app-fqdn>` *(update once Step 4B gives the frontend URL)*

Copy the generated backend HTTPS URL (e.g., `https://placement-api.<region>.azurecontainerapps.io`).

### B. Rebuild Frontend Image with Live Backend URL
1. Set GitHub Repo Variable `VITE_API_BASE_URL` to the backend HTTPS URL (no trailing slash needed; `api.js` strips trailing slashes too).
2. Re-run `.github/workflows/publish-ghcr.yml` via **Actions > Run workflow** (`workflow_dispatch`). Optionally pass `vite_api_base_url` directly as the workflow input.

### C. Frontend Container App (`placement-web`)
- **Image:** `ghcr.io/<owner>/<repo>-frontend:latest`
- **Ingress:** Enabled, External, Target port `80` (HTTPS only).
- **Scale:** Min replicas `0`, Max replicas `2`.
- **Health probe:** HTTP `GET /healthz` on port `80`.

### D. Final CORS Wiring & Smoke Check
1. Set `CORS_ORIGINS` on `placement-api` to the exact HTTPS URL of `placement-web` (comma-separate multiple origins if using a custom domain).
2. Verify:
   - `GET https://<backend-url>/health` returns `status: "healthy"`, `db_status: "connected"`, `mongo_connected: true`.
   - `GET https://<frontend-url>/healthz` returns `200 ok`.
   - Sign in on `https://<frontend-url>`, verify zero CORS errors in DevTools, upload a test profile photo, and confirm persistence across a container revision restart.

---

## 5. Environment Variable Reference (Names Only)

**Backend (Runtime):**
`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL_MODE`, `DB_SSL_CA`, `DB_POOL_SIZE`, `MONGO_URI`, `MONGO_DB_NAME`, `MONGO_ACTIVITY_COLLECTION`, `AUTH_SECRET`, `ADMIN_PASSWORD`, `FILE_ENCRYPTION_KEY`, `CORS_ORIGINS`, `FLASK_DEBUG`, `PORT`

**Frontend (Build-Time Only):**
`VITE_API_BASE_URL`
