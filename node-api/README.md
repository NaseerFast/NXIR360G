# NG3GRIDX — Node.js + PostgreSQL / MySQL Backend

This standalone Express server replaces `laragon-setup/api.php` and `auth_routes.php`.
Cloud Firestore + Firebase Auth remain the primary source of truth for **NG3GRIDX**; this service provides a Node.js SQL mirror and RBAC API using either **PostgreSQL** or **MySQL**.

## 1. Initialize the database

- **PostgreSQL** (recommended):
  ```bash
  psql -U <user> -d <database> -f postgres_schema.sql
  ```
- **MySQL**:
  Reuse the existing schema at `../laragon-setup/full_schema.sql`.

## 2. Configure environment variables

```bash
cd node-api
cp .env.example .env
npm install
```

Edit `.env`:
- Set `DB_CLIENT=postgres` (fill `PG_*`) or `DB_CLIENT=mysql` (fill `MYSQL_*`).
- Set `CORS_ALLOWED_ORIGINS` to your exact frontend URL(s) (comma-separated).
- Optionally set `BOOTSTRAP_MASTER_EMAIL` to grant Master Admin to your email when registering.
- Optionally set `FIREBASE_PROJECT_ID` (for example your Firebase project ID) to accept verified **Firebase Auth ID tokens** directly on `Authorization: Bearer <idToken>` alongside SQL session tokens. Signature verification uses Node's built-in `crypto` and Google's public x509 certificates — no extra packages or service account secret needed.
- Keep `REQUIRE_AUTH_ON_DATA_ROUTES=true` so data routes require a valid Bearer session token or verified Firebase ID token and enforce tenant isolation.
- Keep `FIREBASE_REQUIRE_EMAIL_VERIFIED=true` so only verified email identities can match SQL user rows. Unprovisioned Firebase accounts are rejected (403) unless added to the `users` table or matching `BOOTSTRAP_MASTER_EMAIL`.

## 3. Run the server

```bash
# Development (auto-reloads on edits)
npm run dev

# Production
npm start
```

The server listens on `http://localhost:4000` (or `PORT` from `.env`).

## 4. Connect from NG3GRIDX

Open **NG3GRIDX → System Settings → Hybrid Database Bridge** and set the API endpoint to your running server URL (for example `https://your-api-host.com/api.php` or `http://localhost:4000/api.php`).

The server supports both:
- Legacy query routing: `/?route=health`, `/api.php?route=projects`, `/nxir360-api/api.php?route=field-reports`
- Clean REST paths: `/api/health`, `/api/tenants`, `/api/projects`, `/api/field-reports`, `/api/commercial`, `/api/audit-logs`, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout`, `/api/auth/tenants`, `/api/auth/assign-role`

> **Note on migrating existing PHP users:** New passwords in this Node.js API are hashed with `scrypt`. If you are migrating existing accounts from PHP `password_hash()` (`$2y$` bcrypt), have users re-register or reset their passwords.
