<?php
/**
 * NXIR360 Connect — Complete Laragon PHP Authentication & Multi-Tenant RBAC Routes
 * Save as: C:\laragon\www\nxir360-api\auth_routes.php
 *
 * Features:
 * - User signup (`POST ?route=auth/register`) with bcrypt/argon2 password hashing
 * - User login (`POST ?route=auth/login`) with account & organization status checks
 * - Cryptographic Bearer token generation (64-hex-char CSPRNG, SHA-256 hashed in MySQL)
 * - Session validation (`GET ?route=auth/me`) & logout (`POST ?route=auth/logout`)
 * - Multi-tenant role & permission resolution (Tenant Tier + Platform Master Admin Tier)
 * - Scoped org directory (`GET ?route=auth/tenants`)
 * - RBAC-enforced role assignment (`POST ?route=auth/assign-role`)
 * - Reusable `nxir360_require_auth($pdo, $requestedTenantId)` helper for other API routes
 * - Backwards-compatible with tables missing optional `platform_role` column or `tenants` table
 *
 * Integration in C:\laragon\www\nxir360-api\api.php (inside `default:` branch):
 *   $authRoutesFile = __DIR__ . '/auth_routes.php';
 *   if (file_exists($authRoutesFile)) {
 *       require_once $authRoutesFile;
 *       if (handle_nxir360_auth_route($pdo, $route, $method, $input)) {
 *           break;
 *       }
 *   }
 */

const NXIR360_BOOTSTRAP_MASTER_EMAIL = 'jaafar.nasir71@gmail.com';
const NXIR360_DEFAULT_TENANT_ID = 'tenant-gov-ng';
const NXIR360_SESSION_TTL_HOURS = 12;

const NXIR360_ORG_ROLES = [
    'Administrator',
    'Executive',
    'Project Manager',
    'Site Engineer',
    'Consultant',
    'Finance',
];

const NXIR360_PLATFORM_ROLES = [
    'None',
    'Master Admin',
    'Platform Operations',
    'Platform Support',
    'Platform Billing',
    'Platform Auditor',
];

const NXIR360_ROLE_PERMISSIONS = [
    'Administrator' => [
        'dashboard.view', 'projects.view', 'projects.manage', 'projects.delete',
        'map.view', 'fieldReport.submit', 'reviewQueue.view', 'reviewQueue.act',
        'evidence.view', 'evidence.verify', 'risks.view', 'risks.manage',
        'inspections.view', 'inspections.conduct', 'instructions.view',
        'instructions.issue', 'finance.view', 'finance.manage',
        'reports.view', 'reports.export', 'users.manage', 'settings.manage', 'demo.seed',
    ],
    'Executive' => [
        'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
        'risks.view', 'inspections.view', 'instructions.view',
        'finance.view', 'reports.view', 'reports.export',
    ],
    'Project Manager' => [
        'dashboard.view', 'projects.view', 'projects.manage', 'map.view',
        'fieldReport.submit', 'reviewQueue.view', 'reviewQueue.act',
        'evidence.view', 'evidence.verify', 'risks.view', 'risks.manage',
        'inspections.view', 'inspections.conduct', 'instructions.view',
        'instructions.issue', 'finance.view', 'finance.manage',
        'reports.view', 'reports.export', 'demo.seed',
    ],
    'Site Engineer' => [
        'dashboard.view', 'projects.view', 'map.view', 'fieldReport.submit',
        'evidence.view', 'risks.view', 'risks.manage',
        'inspections.view', 'instructions.view',
    ],
    'Consultant' => [
        'dashboard.view', 'projects.view', 'map.view', 'fieldReport.submit',
        'reviewQueue.view', 'reviewQueue.act', 'evidence.view', 'evidence.verify',
        'risks.view', 'risks.manage', 'inspections.view', 'inspections.conduct',
        'instructions.view', 'instructions.issue', 'finance.view',
        'reports.view', 'reports.export',
    ],
    'Finance' => [
        'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
        'risks.view', 'finance.view', 'finance.manage',
        'reports.view', 'reports.export',
    ],
];

const NXIR360_PLATFORM_PERMISSIONS = [
    'Master Admin' => [
        'platform.console', 'platform.tenants.create', 'platform.tenants.edit',
        'platform.tenants.delete', 'platform.tenants.switch',
        'platform.staff.manage', 'platform.billing.manage', 'platform.audit.view',
    ],
    'Platform Operations' => [
        'platform.console', 'platform.tenants.create', 'platform.tenants.edit',
        'platform.tenants.switch', 'platform.audit.view',
    ],
    'Platform Support' => [
        'platform.console', 'platform.tenants.switch',
    ],
    'Platform Billing' => [
        'platform.console', 'platform.billing.manage', 'platform.tenants.edit',
    ],
    'Platform Auditor' => [
        'platform.console', 'platform.audit.view', 'platform.tenants.switch',
    ],
    'None' => [],
];

function nxir360_json(int $status, array $payload): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode($payload);
}

function nxir360_valid_tenant_id(string $raw): string {
    $trimmed = trim($raw);
    if (preg_match('/^[a-zA-Z0-9_\-]{1,64}$/', $trimmed)) {
        return $trimmed;
    }
    return NXIR360_DEFAULT_TENANT_ID;
}

function nxir360_has_column(PDO $pdo, string $table, string $column): bool {
    static $cache = [];
    $key = $table . '.' . $column;
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }
    try {
        $stmt = $pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c'
        );
        $stmt->execute([':t' => $table, ':c' => $column]);
        $cache[$key] = ((int)$stmt->fetchColumn()) > 0;
    } catch (Throwable $e) {
        $cache[$key] = false;
    }
    return $cache[$key];
}

function nxir360_has_table(PDO $pdo, string $table): bool {
    static $cache = [];
    if (array_key_exists($table, $cache)) {
        return $cache[$table];
    }
    try {
        $stmt = $pdo->prepare(
            'SELECT COUNT(*) FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t'
        );
        $stmt->execute([':t' => $table]);
        $cache[$table] = ((int)$stmt->fetchColumn()) > 0;
    } catch (Throwable $e) {
        $cache[$table] = false;
    }
    return $cache[$table];
}

function nxir360_fetch_tenant(PDO $pdo, string $tenantId): ?array {
    if (!nxir360_has_table($pdo, 'tenants')) {
        return null;
    }
    $stmt = $pdo->prepare('SELECT * FROM tenants WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $tenantId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function nxir360_bearer_token(): ?string {
    $header = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
    if (!$header && function_exists('apache_request_headers')) {
        $all = apache_request_headers();
        $header = $all['Authorization'] ?? $all['authorization'] ?? '';
    }
    if (preg_match('/^Bearer\s+([a-f0-9]{64})$/i', trim($header), $m)) {
        return $m[1];
    }
    return null;
}

function nxir360_effective_roles(array $row): array {
    $email = strtolower(trim((string)($row['email'] ?? '')));
    $role = in_array($row['role'] ?? '', NXIR360_ORG_ROLES, true) ? $row['role'] : 'Site Engineer';
    $platformRole = in_array($row['platform_role'] ?? 'None', NXIR360_PLATFORM_ROLES, true)
        ? ($row['platform_role'] ?? 'None')
        : 'None';

    if ($email === NXIR360_BOOTSTRAP_MASTER_EMAIL) {
        $role = 'Administrator';
        $platformRole = 'Master Admin';
    }

    return [$role, $platformRole];
}

function nxir360_is_platform_staff(string $platformRole): bool {
    return $platformRole !== 'None' && isset(NXIR360_PLATFORM_PERMISSIONS[$platformRole]);
}

function nxir360_resolve_access(array $row, ?array $tenantRow): array {
    [$role, $platformRole] = nxir360_effective_roles($row);
    $isPlatformStaff = nxir360_is_platform_staff($platformRole);
    $isMasterAdmin = $platformRole === 'Master Admin';

    $permissions = NXIR360_ROLE_PERMISSIONS[$role] ?? [];
    if ($isPlatformStaff) {
        $permissions[] = 'tenants.switch';
    }
    $platformPermissions = NXIR360_PLATFORM_PERMISSIONS[$platformRole] ?? [];

    return [
        'tenantId' => $row['tenant_id'] ?: NXIR360_DEFAULT_TENANT_ID,
        'tenantName' => $tenantRow['name'] ?? ($row['organisation'] ?: 'NXIR360 Workspace'),
        'sectorType' => $tenantRow['sector_type'] ?? 'GOVERNMENT',
        'tenantStatus' => $tenantRow['status'] ?? 'Active',
        'role' => $role,
        'platformRole' => $platformRole,
        'isPlatformStaff' => $isPlatformStaff,
        'isMasterAdmin' => $isMasterAdmin,
        'canSwitchTenants' => in_array('platform.tenants.switch', $platformPermissions, true),
        'permissions' => array_values(array_unique($permissions)),
        'platformPermissions' => $platformPermissions,
    ];
}

function nxir360_public_user(array $row): array {
    [$role, $platformRole] = nxir360_effective_roles($row);

    $assigned = [];
    if (!empty($row['assigned_project_ids'])) {
        $decoded = json_decode($row['assigned_project_ids'], true);
        if (is_array($decoded)) {
            $assigned = array_values(array_filter($decoded, 'is_string'));
        }
    }

    return [
        'uid' => $row['uid'],
        'tenantId' => $row['tenant_id'] ?: NXIR360_DEFAULT_TENANT_ID,
        'name' => $row['name'],
        'email' => $row['email'],
        'role' => $role,
        'platformRole' => $platformRole,
        'organisation' => $row['organisation'] ?: 'NXIR360 Infrastructure Ltd',
        'accountStatus' => $row['account_status'],
        'assignedProjectIds' => $assigned,
        'lastLoginAt' => !empty($row['last_login_at']) ? gmdate('c', strtotime($row['last_login_at'])) : null,
        'createdAt' => !empty($row['created_at']) ? gmdate('c', strtotime($row['created_at'])) : null,
        'updatedAt' => !empty($row['updated_at']) ? gmdate('c', strtotime($row['updated_at'])) : null,
    ];
}

function nxir360_issue_session(PDO $pdo, string $userId, int $ttlHours = NXIR360_SESSION_TTL_HOURS): string {
    // Clean up expired sessions for this user to keep user_sessions compact
    $cleanup = $pdo->prepare('DELETE FROM user_sessions WHERE user_id = :uid AND expires_at <= UTC_TIMESTAMP()');
    $cleanup->execute([':uid' => $userId]);

    $token = bin2hex(random_bytes(32)); // 256-bit cryptographically secure Bearer token
    $tokenHash = hash('sha256', $token);
    $expiresAt = gmdate('Y-m-d H:i:s', time() + ($ttlHours * 3600));

    $stmt = $pdo->prepare(
        'INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES (:uid, :hash, :exp)'
    );
    $stmt->execute([
        ':uid' => $userId,
        ':hash' => $tokenHash,
        ':exp' => $expiresAt,
    ]);

    return $token;
}

function nxir360_session_user(PDO $pdo): ?array {
    $token = nxir360_bearer_token();
    if (!$token) {
        return null;
    }

    $hash = hash('sha256', $token);
    $stmt = $pdo->prepare(
        'SELECT u.* FROM user_sessions s
         JOIN users u ON u.uid = s.user_id
         WHERE s.token_hash = :hash AND s.expires_at > UTC_TIMESTAMP()
         LIMIT 1'
    );
    $stmt->execute([':hash' => $hash]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);

    return $row ?: null;
}

/**
 * Reusable guard for protecting non-auth API routes (projects, field-reports, commercial, audit-logs).
 * Returns ['userRow' => ..., 'user' => ..., 'access' => ..., 'effectiveTenantId' => ...], or exits with 401/403.
 */
function nxir360_require_auth(PDO $pdo, ?string $requestedTenantId = null): array {
    $row = nxir360_session_user($pdo);
    if (!$row) {
        nxir360_json(401, ['ok' => false, 'error' => 'Authentication required or session expired.']);
        exit();
    }

    if (($row['account_status'] ?? '') !== 'Active') {
        nxir360_json(403, ['ok' => false, 'error' => 'Account is not active.']);
        exit();
    }

    $tenantRow = nxir360_fetch_tenant($pdo, $row['tenant_id'] ?: NXIR360_DEFAULT_TENANT_ID);
    $access = nxir360_resolve_access($row, $tenantRow);

    if (!$access['isPlatformStaff'] && $access['tenantStatus'] === 'Suspended') {
        nxir360_json(403, ['ok' => false, 'error' => 'Your organization workspace is currently suspended.']);
        exit();
    }

    $effectiveTenantId = $access['tenantId'];
    if ($requestedTenantId !== null && trim($requestedTenantId) !== '') {
        $cleanReq = nxir360_valid_tenant_id($requestedTenantId);
        if ($cleanReq !== $access['tenantId']) {
            if (!$access['canSwitchTenants']) {
                nxir360_json(403, ['ok' => false, 'error' => 'Cross-tenant access denied.']);
                exit();
            }
            $effectiveTenantId = $cleanReq;
        }
    }

    return [
        'userRow' => $row,
        'user' => nxir360_public_user($row),
        'access' => $access,
        'effectiveTenantId' => $effectiveTenantId,
    ];
}

function handle_nxir360_auth_route(PDO $pdo, string $route, string $method, ?array $body): bool {
    $hasPlatformCol = nxir360_has_column($pdo, 'users', 'platform_role');

    // -------------------------------------------------------------------------
    // POST ?route=auth/register — Create account with multi-tenant role setup
    // -------------------------------------------------------------------------
    if ($route === 'auth/register' && $method === 'POST') {
        $name = trim((string)($body['name'] ?? ''));
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');
        $organisation = trim((string)($body['organisation'] ?? 'NXIR360 Infrastructure Ltd'));
        $tenantId = nxir360_valid_tenant_id((string)($body['tenantId'] ?? NXIR360_DEFAULT_TENANT_ID));

        if ($name === '' || strlen($name) > 160) {
            nxir360_json(400, ['ok' => false, 'error' => 'Please enter your full name.']);
            return true;
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 200) {
            nxir360_json(400, ['ok' => false, 'error' => 'Please enter a valid email address.']);
            return true;
        }
        if (strlen($password) < 8) {
            nxir360_json(400, ['ok' => false, 'error' => 'Password must be at least 8 characters long.']);
            return true;
        }

        // If a tenants table exists, prevent signup into a suspended organization
        $tenantRow = nxir360_fetch_tenant($pdo, $tenantId);
        if ($tenantRow && ($tenantRow['status'] ?? 'Active') === 'Suspended' && $email !== NXIR360_BOOTSTRAP_MASTER_EMAIL) {
            nxir360_json(403, ['ok' => false, 'error' => 'This organization is currently suspended and cannot accept new signups.']);
            return true;
        }

        $check = $pdo->prepare('SELECT uid FROM users WHERE email = :email LIMIT 1');
        $check->execute([':email' => $email]);
        if ($check->fetch()) {
            nxir360_json(409, ['ok' => false, 'error' => 'An account with this email already exists.']);
            return true;
        }

        // Role assignment: bootstrap email => Master Admin; first user in DB => Administrator; others => Site Engineer
        $countStmt = $pdo->query('SELECT COUNT(*) AS cnt FROM users');
        $isFirstUser = ((int)($countStmt->fetch(PDO::FETCH_ASSOC)['cnt'] ?? 0)) === 0;
        $isBootstrap = $email === NXIR360_BOOTSTRAP_MASTER_EMAIL;
        $role = ($isBootstrap || $isFirstUser) ? 'Administrator' : 'Site Engineer';
        $platformRole = $isBootstrap ? 'Master Admin' : 'None';

        $uid = 'usr_' . bin2hex(random_bytes(8));
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $now = gmdate('Y-m-d H:i:s');
        $cleanOrg = $organisation !== '' ? substr($organisation, 0, 160) : ($tenantRow['name'] ?? 'NXIR360 Infrastructure Ltd');

        if ($hasPlatformCol) {
            $ins = $pdo->prepare(
                'INSERT INTO users (uid, tenant_id, name, email, password_hash, role, platform_role, organisation, account_status, assigned_project_ids, last_login_at, created_at, updated_at)
                 VALUES (:uid, :tenant, :name, :email, :hash, :role, :prole, :org, :status, :assigned, :login, :created, :updated)'
            );
            $ins->execute([
                ':uid' => $uid,
                ':tenant' => $tenantId,
                ':name' => $name,
                ':email' => $email,
                ':hash' => $hash,
                ':role' => $role,
                ':prole' => $platformRole,
                ':org' => $cleanOrg,
                ':status' => 'Active',
                ':assigned' => json_encode([]),
                ':login' => $now,
                ':created' => $now,
                ':updated' => $now,
            ]);
        } else {
            $ins = $pdo->prepare(
                'INSERT INTO users (uid, tenant_id, name, email, password_hash, role, organisation, account_status, assigned_project_ids, last_login_at, created_at, updated_at)
                 VALUES (:uid, :tenant, :name, :email, :hash, :role, :org, :status, :assigned, :login, :created, :updated)'
            );
            $ins->execute([
                ':uid' => $uid,
                ':tenant' => $tenantId,
                ':name' => $name,
                ':email' => $email,
                ':hash' => $hash,
                ':role' => $role,
                ':org' => $cleanOrg,
                ':status' => 'Active',
                ':assigned' => json_encode([]),
                ':login' => $now,
                ':created' => $now,
                ':updated' => $now,
            ]);
        }

        $userStmt = $pdo->prepare('SELECT * FROM users WHERE uid = :uid LIMIT 1');
        $userStmt->execute([':uid' => $uid]);
        $userRow = $userStmt->fetch(PDO::FETCH_ASSOC);
        $token = nxir360_issue_session($pdo, $uid);

        nxir360_json(201, [
            'ok' => true,
            'data' => [
                'token' => $token,
                'expiresIn' => NXIR360_SESSION_TTL_HOURS * 3600,
                'user' => nxir360_public_user($userRow),
                'access' => nxir360_resolve_access($userRow, $tenantRow),
            ],
        ]);
        return true;
    }

    // -------------------------------------------------------------------------
    // POST ?route=auth/login — Authenticate & issue Bearer session token
    // -------------------------------------------------------------------------
    if ($route === 'auth/login' && $method === 'POST') {
        $email = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
            nxir360_json(400, ['ok' => false, 'error' => 'Email and password are required.']);
            return true;
        }

        $stmt = $pdo->prepare('SELECT * FROM users WHERE email = :email LIMIT 1');
        $stmt->execute([':email' => $email]);
        $userRow = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$userRow || !password_verify($password, $userRow['password_hash'])) {
            nxir360_json(401, ['ok' => false, 'error' => 'Invalid email or password.']);
            return true;
        }

        if (($userRow['account_status'] ?? '') !== 'Active') {
            nxir360_json(403, [
                'ok' => false,
                'error' => 'Your account is currently ' . $userRow['account_status'] . '. Contact an Administrator.',
            ]);
            return true;
        }

        $tenantRow = nxir360_fetch_tenant($pdo, $userRow['tenant_id'] ?: NXIR360_DEFAULT_TENANT_ID);
        $access = nxir360_resolve_access($userRow, $tenantRow);

        if (!$access['isPlatformStaff'] && $access['tenantStatus'] === 'Suspended') {
            nxir360_json(403, [
                'ok' => false,
                'error' => 'Your organization workspace is currently suspended. Contact platform support.',
            ]);
            return true;
        }

        $now = gmdate('Y-m-d H:i:s');
        $upd = $pdo->prepare('UPDATE users SET last_login_at = :now, updated_at = :now WHERE uid = :uid');
        $upd->execute([':now' => $now, ':uid' => $userRow['uid']]);
        $userRow['last_login_at'] = $now;

        $token = nxir360_issue_session($pdo, $userRow['uid']);
        nxir360_json(200, [
            'ok' => true,
            'data' => [
                'token' => $token,
                'expiresIn' => NXIR360_SESSION_TTL_HOURS * 3600,
                'user' => nxir360_public_user($userRow),
                'access' => $access,
            ],
        ]);
        return true;
    }

    // -------------------------------------------------------------------------
    // GET ?route=auth/me — Validate Bearer session & return resolved access
    // -------------------------------------------------------------------------
    if ($route === 'auth/me' && $method === 'GET') {
        $token = nxir360_bearer_token();
        if (!$token) {
            nxir360_json(401, ['ok' => false, 'error' => 'Missing Bearer token.']);
            return true;
        }

        $userRow = nxir360_session_user($pdo);
        if (!$userRow) {
            nxir360_json(401, ['ok' => false, 'error' => 'Session expired or invalid.']);
            return true;
        }

        if (($userRow['account_status'] ?? '') !== 'Active') {
            nxir360_json(403, [
                'ok' => false,
                'error' => 'Your account is currently ' . $userRow['account_status'] . '.',
            ]);
            return true;
        }

        $tenantRow = nxir360_fetch_tenant($pdo, $userRow['tenant_id'] ?: NXIR360_DEFAULT_TENANT_ID);
        $access = nxir360_resolve_access($userRow, $tenantRow);

        nxir360_json(200, [
            'ok' => true,
            'data' => [
                'user' => nxir360_public_user($userRow),
                'access' => $access,
            ],
        ]);
        return true;
    }

    // -------------------------------------------------------------------------
    // POST ?route=auth/logout — Revoke current session token
    // -------------------------------------------------------------------------
    if ($route === 'auth/logout' && $method === 'POST') {
        $token = nxir360_bearer_token();
        if ($token) {
            $hash = hash('sha256', $token);
            $del = $pdo->prepare('DELETE FROM user_sessions WHERE token_hash = :hash');
            $del->execute([':hash' => $hash]);
        }
        nxir360_json(200, ['ok' => true]);
        return true;
    }

    // -------------------------------------------------------------------------
    // GET ?route=auth/tenants — List workspaces permitted for this user
    // -------------------------------------------------------------------------
    if ($route === 'auth/tenants' && $method === 'GET') {
        $auth = nxir360_require_auth($pdo);
        if (!nxir360_has_table($pdo, 'tenants')) {
            nxir360_json(200, ['ok' => true, 'data' => []]);
            return true;
        }

        if ($auth['access']['isPlatformStaff']) {
            $stmt = $pdo->query('SELECT * FROM tenants ORDER BY created_at DESC');
            nxir360_json(200, ['ok' => true, 'data' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
            return true;
        }

        $stmt = $pdo->prepare('SELECT * FROM tenants WHERE id = :tid LIMIT 1');
        $stmt->execute([':tid' => $auth['access']['tenantId']]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        nxir360_json(200, ['ok' => true, 'data' => $row ? [$row] : []]);
        return true;
    }

    // -------------------------------------------------------------------------
    // POST ?route=auth/assign-role — RBAC-protected role & sub-role management
    // -------------------------------------------------------------------------
    if ($route === 'auth/assign-role' && $method === 'POST') {
        $auth = nxir360_require_auth($pdo);
        $actorAccess = $auth['access'];

        $targetUid = trim((string)($body['uid'] ?? ''));
        if ($targetUid === '') {
            nxir360_json(400, ['ok' => false, 'error' => 'Target user uid is required.']);
            return true;
        }

        $stmt = $pdo->prepare('SELECT * FROM users WHERE uid = :uid LIMIT 1');
        $stmt->execute([':uid' => $targetUid]);
        $target = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$target) {
            nxir360_json(404, ['ok' => false, 'error' => 'User not found.']);
            return true;
        }

        $isActorMaster = $actorAccess['isMasterAdmin'];
        $isActorTenantAdmin = $actorAccess['role'] === 'Administrator';
        $sameTenant = ($target['tenant_id'] === $actorAccess['tenantId']);

        if (!$isActorMaster && !($isActorTenantAdmin && $sameTenant)) {
            nxir360_json(403, ['ok' => false, 'error' => 'Insufficient permissions to modify this user.']);
            return true;
        }

        $newRole = isset($body['role']) ? (string)$body['role'] : $target['role'];
        if (!in_array($newRole, NXIR360_ORG_ROLES, true)) {
            nxir360_json(400, ['ok' => false, 'error' => 'Invalid organization role.']);
            return true;
        }

        $newStatus = isset($body['accountStatus']) ? (string)$body['accountStatus'] : $target['account_status'];
        if (!in_array($newStatus, ['Active', 'Suspended', 'Pending'], true)) {
            nxir360_json(400, ['ok' => false, 'error' => 'Invalid account status.']);
            return true;
        }

        $newTenantId = $target['tenant_id'];
        if (isset($body['tenantId'])) {
            $requestedTenant = nxir360_valid_tenant_id((string)$body['tenantId']);
            if ($requestedTenant !== $target['tenant_id'] && !$isActorMaster) {
                nxir360_json(403, ['ok' => false, 'error' => 'Only the Master Admin can move users across organizations.']);
                return true;
            }
            $newTenantId = $requestedTenant;
        }

        $newPlatformRole = $target['platform_role'] ?? 'None';
        if (array_key_exists('platformRole', $body ?? [])) {
            $requestedPlatformRole = (string)$body['platformRole'];
            if (!$isActorMaster) {
                nxir360_json(403, ['ok' => false, 'error' => 'Only the Master Admin can assign platform sub-roles.']);
                return true;
            }
            if (!in_array($requestedPlatformRole, NXIR360_PLATFORM_ROLES, true)) {
                nxir360_json(400, ['ok' => false, 'error' => 'Invalid platform role.']);
                return true;
            }
            $newPlatformRole = $requestedPlatformRole;
        }

        // Protect bootstrap Master Admin from demotion or suspension
        if (strtolower((string)$target['email']) === NXIR360_BOOTSTRAP_MASTER_EMAIL) {
            $newRole = 'Administrator';
            $newPlatformRole = 'Master Admin';
            $newStatus = 'Active';
        }

        $newAssigned = $target['assigned_project_ids'];
        if (isset($body['assignedProjectIds']) && is_array($body['assignedProjectIds'])) {
            $filtered = array_values(array_filter($body['assignedProjectIds'], 'is_string'));
            $newAssigned = json_encode($filtered);
        }

        $now = gmdate('Y-m-d H:i:s');
        if ($hasPlatformCol) {
            $upd = $pdo->prepare(
                'UPDATE users
                 SET tenant_id = :tid, role = :role, platform_role = :prole,
                     account_status = :status, assigned_project_ids = :assigned, updated_at = :now
                 WHERE uid = :uid'
            );
            $upd->execute([
                ':tid' => $newTenantId,
                ':role' => $newRole,
                ':prole' => $newPlatformRole,
                ':status' => $newStatus,
                ':assigned' => $newAssigned,
                ':now' => $now,
                ':uid' => $targetUid,
            ]);
        } else {
            $upd = $pdo->prepare(
                'UPDATE users
                 SET tenant_id = :tid, role = :role,
                     account_status = :status, assigned_project_ids = :assigned, updated_at = :now
                 WHERE uid = :uid'
            );
            $upd->execute([
                ':tid' => $newTenantId,
                ':role' => $newRole,
                ':status' => $newStatus,
                ':assigned' => $newAssigned,
                ':now' => $now,
                ':uid' => $targetUid,
            ]);
        }

        // Immediately revoke active sessions if user was suspended
        if ($newStatus !== 'Active') {
            $revoke = $pdo->prepare('DELETE FROM user_sessions WHERE user_id = :uid');
            $revoke->execute([':uid' => $targetUid]);
        }

        $refresh = $pdo->prepare('SELECT * FROM users WHERE uid = :uid LIMIT 1');
        $refresh->execute([':uid' => $targetUid]);
        $updatedRow = $refresh->fetch(PDO::FETCH_ASSOC);
        $tenantRow = nxir360_fetch_tenant($pdo, $updatedRow['tenant_id'] ?: NXIR360_DEFAULT_TENANT_ID);

        nxir360_json(200, [
            'ok' => true,
            'data' => [
                'user' => nxir360_public_user($updatedRow),
                'access' => nxir360_resolve_access($updatedRow, $tenantRow),
            ],
        ]);
        return true;
    }

    return false;
}
