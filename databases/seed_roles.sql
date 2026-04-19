-- Seed roles for Remunerate access control
-- Run this on each tenant database

-- 1. Allow users without a personal info profile (system-only users)
ALTER TABLE users MODIFY COLUMN user_personal_info_id INT NULL;

-- 2. Insert roles
INSERT IGNORE INTO roles (name, route, created_at, updated_at)
VALUES
    ('admin', '/admin', NOW(), NOW()),
    ('user',  '/user',  NOW(), NOW());

-- 3. Assign admin role to your user (adjust email)
-- INSERT IGNORE INTO user_has_roles (users_id, roles_id, created_at, updated_at)
-- SELECT u.id, r.id, NOW(), NOW()
-- FROM users u, roles r
-- WHERE u.email = 'tu@email.com' AND r.name = 'admin';
