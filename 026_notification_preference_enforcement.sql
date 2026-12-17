-- 026_notification_preference_enforcement.sql
-- Respect in-app and category notification preferences at insertion time.
BEGIN;

CREATE OR REPLACE FUNCTION enforce_notification_preferences()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  prefs notification_preferences%ROWTYPE;
BEGIN
  SELECT * INTO prefs
  FROM notification_preferences
  WHERE user_id = NEW.user_id;

  IF NOT FOUND THEN
    IF NEW.category LIKE 'advertising_%' THEN
      RETURN NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NOT prefs.in_app_enabled THEN
    RETURN NULL;
  END IF;

  IF NEW.category LIKE 'profile_%' AND NOT prefs.profile_activity_enabled THEN
    RETURN NULL;
  END IF;

  IF NEW.category LIKE 'room_%' AND NOT prefs.room_updates_enabled THEN
    RETURN NULL;
  END IF;

  IF NEW.category LIKE 'advertising_%' AND NOT prefs.advertising_enabled THEN
    RETURN NULL;
  END IF;

  IF NEW.category LIKE 'system_%' AND NOT prefs.system_announcements_enabled THEN
    RETURN NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notification_preferences ON app_notifications;
CREATE TRIGGER trg_notification_preferences
BEFORE INSERT ON app_notifications
FOR EACH ROW
EXECUTE FUNCTION enforce_notification_preferences();

COMMIT;
