-- ADMIN_SETUP.sql
-- Replace @yourusername with the username of the account you control.
-- Run only after applying migrations 012 and 027.
INSERT INTO admin_accounts (user_id, role_id, status)
SELECT u.id, r.id, 'active'
FROM users u
JOIN admin_roles r ON r.role_key = 'super_admin'
WHERE LOWER(u.username) = LOWER('@yourusername')
ON CONFLICT (user_id) DO NOTHING;
