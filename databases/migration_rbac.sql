-- ============================================================
-- MIGRACIÓN RBAC — Permisos granulares por módulo y acción
-- Ejecutar en cada tenant DB (no en la DB central de tenancy)
-- ============================================================

-- 1. Módulos del sistema
CREATE TABLE IF NOT EXISTS sys_modules (
    id        INT PRIMARY KEY AUTO_INCREMENT,
    slug      VARCHAR(60)  NOT NULL UNIQUE,  -- clave usada en código (ej: 'employees')
    name      VARCHAR(100) NOT NULL,          -- nombre visible (ej: 'Colaboradores')
    icon      VARCHAR(60)  NULL,
    sort_order INT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Permisos posibles por módulo
CREATE TABLE IF NOT EXISTS sys_permissions (
    id        INT PRIMARY KEY AUTO_INCREMENT,
    module_id INT         NOT NULL,
    action    VARCHAR(60) NOT NULL,   -- list | create | update | delete | + acciones especiales
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_module_action (module_id, action),
    FOREIGN KEY (module_id) REFERENCES sys_modules(id) ON DELETE CASCADE
);

-- 3. Permisos asignados a roles
CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       BIGINT NOT NULL,
    permission_id INT    NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    FOREIGN KEY (role_id)       REFERENCES roles(id)           ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES sys_permissions(id) ON DELETE CASCADE
);

-- 4. Overrides individuales por usuario (prioridad sobre el rol)
CREATE TABLE IF NOT EXISTS user_permissions (
    user_id       BIGINT  NOT NULL,
    permission_id INT     NOT NULL,
    granted       TINYINT NOT NULL DEFAULT 1,  -- 1=permitir, 0=denegar explícitamente
    PRIMARY KEY (user_id, permission_id),
    FOREIGN KEY (user_id)       REFERENCES users(id)           ON DELETE CASCADE,
    FOREIGN KEY (permission_id) REFERENCES sys_permissions(id) ON DELETE CASCADE
);

-- ============================================================
-- SEED — Módulos del sistema
-- ============================================================
INSERT INTO sys_modules (slug, name, icon, sort_order) VALUES
    ('employees',          'Colaboradores',          'id-badge',              1),
    ('contracts',          'Contratos',              'file alternate',        2),
    ('payrolltemplate',    'Plantilla Remuneración', 'newspaper outline',     3),
    ('liquidations',       'Liquidaciones',          'money bill alternate',  4),
    ('finiquitos',         'Finiquitos',             'file alternate outline',5),
    ('vacaciones',         'Vacaciones',             'sun outline',           6),
    ('prestamos',          'Préstamos',              'credit card outline',   7),
    ('lre',                'LRE / Previred',         'book',                  8),
    ('banco',              'Archivo Banco',          'university',            9),
    ('licencias',          'Licencias Médicas',      'hospital',             10),
    ('horas_extra',        'Horas Extra',            'time',                 11),
    ('companies',          'Empresas',               'building',             12),
    ('concepts',           'Conceptos',              'list',                 13),
    ('typesconcepts',      'Tipos de Conceptos',     'tags',                 14),
    ('internalcategories', 'Categorías Internas',    'sitemap',              15),
    ('institutions',       'Instituciones',          'university',           16),
    ('remunerationbook',   'Libro Remuneraciones',   'book open',            17),
    ('lists',              'Listas',                 'list alternate',       18),
    ('variables',          'Variables Generales',    'sliders horizontal',   19),
    ('users',              'Usuarios',               'users',                20),
    ('dashboard',          'Tablero',                'home',                 21)
ON DUPLICATE KEY UPDATE name = VALUES(name);

-- ============================================================
-- SEED — Permisos por módulo
-- ============================================================
INSERT INTO sys_permissions (module_id, action)
SELECT m.id, a.action FROM sys_modules m
JOIN (
    SELECT 'list'   AS action UNION ALL
    SELECT 'create' UNION ALL
    SELECT 'update' UNION ALL
    SELECT 'delete'
) a ON TRUE
ON DUPLICATE KEY UPDATE action = VALUES(action);

-- Acciones especiales de módulos específicos
INSERT INTO sys_permissions (module_id, action)
SELECT m.id, a.action FROM sys_modules m
JOIN (
    SELECT 'employees'    AS slug, 'contract'         AS action UNION ALL
    SELECT 'employees',            'payrolltemplate'             UNION ALL
    SELECT 'liquidations',         'approve'                     UNION ALL
    SELECT 'liquidations',         'mark_paid'                   UNION ALL
    SELECT 'liquidations',         'download_lre'                UNION ALL
    SELECT 'liquidations',         'download_previred'           UNION ALL
    SELECT 'liquidations',         'download_excel'              UNION ALL
    SELECT 'vacaciones',           'approve'                     UNION ALL
    SELECT 'finiquitos',           'approve'                     UNION ALL
    SELECT 'licencias',            'approve'
) a ON m.slug = a.slug
ON DUPLICATE KEY UPDATE action = VALUES(action);

-- ============================================================
-- SEED — Nuevos roles de negocio
-- ============================================================
INSERT IGNORE INTO roles (name, route) VALUES
    ('rrhh',      '/home'),
    ('contador',  '/home'),
    ('asistente', '/home');

-- ============================================================
-- SEED — Permisos del rol ADMIN (acceso total)
-- ============================================================
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r, sys_permissions p
WHERE r.name = 'admin';

-- ============================================================
-- SEED — Permisos del rol RRHH
-- (colaboradores, contratos, plantilla, vacaciones, licencias, horas extra)
-- ============================================================
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN sys_permissions p ON TRUE
JOIN sys_modules m ON m.id = p.module_id
WHERE r.name = 'rrhh'
  AND m.slug IN ('employees','contracts','payrolltemplate','vacaciones','licencias','horas_extra','dashboard')
  AND p.action IN ('list','create','update','contract','payrolltemplate');

-- ============================================================
-- SEED — Permisos del rol CONTADOR
-- (liquidaciones completo, LRE, previred, banco, préstamos, empresas)
-- ============================================================
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN sys_permissions p ON TRUE
JOIN sys_modules m ON m.id = p.module_id
WHERE r.name = 'contador'
  AND (
    (m.slug = 'liquidations')
    OR (m.slug = 'lre'       AND p.action = 'list')
    OR (m.slug = 'banco'     AND p.action IN ('list','create'))
    OR (m.slug = 'prestamos' AND p.action IN ('list','create','update'))
    OR (m.slug = 'companies' AND p.action IN ('list','create','update'))
    OR (m.slug = 'dashboard' AND p.action = 'list')
    OR (m.slug = 'employees' AND p.action = 'list')
  );

-- ============================================================
-- SEED — Permisos del rol ASISTENTE
-- (solo lectura en la mayoría, sin eliminación ni aprobaciones)
-- ============================================================
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN sys_permissions p ON TRUE
JOIN sys_modules m ON m.id = p.module_id
WHERE r.name = 'asistente'
  AND m.slug IN ('employees','contracts','liquidations','vacaciones','dashboard')
  AND p.action = 'list';

-- ============================================================
-- SEED — Permisos del rol USER (acceso mínimo)
-- ============================================================
INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN sys_permissions p ON TRUE
JOIN sys_modules m ON m.id = p.module_id
WHERE r.name = 'user'
  AND m.slug IN ('dashboard')
  AND p.action = 'list';
