-- 027_seed_admin_roles.sql
-- Seed least-privilege administrator roles and permissions.
BEGIN;

INSERT INTO admin_roles (role_key, title, description, is_system_role) VALUES
  ('super_admin', 'مدیر کل', 'دسترسی کامل مدیریتی', TRUE),
  ('ads_manager', 'مدیر تبلیغات', 'بررسی و مدیریت درخواست‌های تبلیغاتی', TRUE),
  ('technical_admin', 'مدیر فنی', 'پایش اتاق‌ها و رویدادهای فنی', TRUE)
ON CONFLICT (role_key) DO NOTHING;

INSERT INTO admin_permissions (permission_key, title, description) VALUES
  ('ads.review', 'بررسی تبلیغات', 'مشاهده و تایید یا رد درخواست‌های تبلیغاتی'),
  ('ads.manage', 'مدیریت تبلیغات', 'مدیریت وضعیت و مبلغ تبلیغات'),
  ('rooms.monitor', 'پایش اتاق‌ها', 'مشاهده وضعیت فنی اتاق‌ها'),
  ('rooms.manage', 'مدیریت اتاق‌ها', 'مدیریت ظرفیت و وضعیت اتاق‌ها'),
  ('security.view', 'مشاهده امنیت', 'مشاهده رویدادهای امنیتی'),
  ('users.manage', 'مدیریت کاربران', 'مدیریت حساب‌ها و نقش‌ها'),
  ('audit.view', 'مشاهده گزارش‌ها', 'مشاهده گزارش رویدادهای مدیریتی')
ON CONFLICT (permission_key) DO NOTHING;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r CROSS JOIN admin_permissions p
WHERE r.role_key = 'super_admin'
ON CONFLICT DO NOTHING;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r JOIN admin_permissions p ON p.permission_key IN ('ads.review', 'ads.manage')
WHERE r.role_key = 'ads_manager'
ON CONFLICT DO NOTHING;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r JOIN admin_permissions p ON p.permission_key IN ('rooms.monitor', 'rooms.manage', 'security.view', 'audit.view')
WHERE r.role_key = 'technical_admin'
ON CONFLICT DO NOTHING;

COMMIT;
