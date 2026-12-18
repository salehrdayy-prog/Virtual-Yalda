-- 033_recreation_quiz_catalog.sql
-- Seed safe, non-monetary multiplayer quiz modes for guest accounts.
BEGIN;

INSERT INTO recreation_catalog
    (game_key, title, description, category, supports_solo, supports_multiplayer,
     min_players, max_players, has_difficulty, is_enabled, sort_order)
VALUES
    ('trivia_duel', 'دوئل اطلاعات', 'رقابت اطلاعاتی دونفره با امتیازدهی سمت سرور', 'quiz', FALSE, TRUE, 2, 2, TRUE, TRUE, 10),
    ('group_quiz', 'مسابقه گروهی', 'مسابقه اطلاعاتی گروهی برای ۳ تا ۳۰ نفر', 'quiz', FALSE, TRUE, 3, 30, TRUE, TRUE, 20)
ON CONFLICT (game_key) DO UPDATE
SET title = EXCLUDED.title,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    supports_solo = EXCLUDED.supports_solo,
    supports_multiplayer = EXCLUDED.supports_multiplayer,
    min_players = EXCLUDED.min_players,
    max_players = EXCLUDED.max_players,
    has_difficulty = EXCLUDED.has_difficulty,
    is_enabled = TRUE,
    sort_order = EXCLUDED.sort_order;

COMMIT;
