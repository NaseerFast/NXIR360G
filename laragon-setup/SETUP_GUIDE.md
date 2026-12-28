# NXIR360 Connect — Laragon Backend Setup

Copy these files from `laragon-setup/` onto your local Windows PC:

1. **PHP files → `C:\laragon\www\nxir360-api\`**
   - `api.php`
   - `auth_routes.php`
   *(Make sure Windows File Explorer didn't rename either file to `.php.txt`.)*

2. **MySQL schema → Run in HeidiSQL or phpMyAdmin**
   - Fresh install: run `full_schema.sql` (creates `nxir360_connect`, all 7 tables, and seeds the 4 default organizations).
   - Existing database without auth tables: run `auth_schema.sql` inside `nxir360_connect`.
   - Existing `users` table missing `platform_role`: run the `ALTER TABLE` comment at the top of `auth_schema.sql`.

3. **Verify routes**
   - Health: `https://<your-ngrok-domain>/nxir360-api/api.php?route=health`
   - Auth check: `https://<your-ngrok-domain>/nxir360-api/api.php?route=auth/me` (should return `401 {"ok":false,"error":"Missing Bearer token."}` instead of `404`).

4. **Production Hardening Note**
   - Before deploying publicly, replace `Access-Control-Allow-Origin: *` with your exact frontend origin, set a non-empty MySQL password, and guard non-health routes in `api.php` with `nxir360_require_auth($pdo, $tenantId)`.
