# Virtual Yalda — database and deployment notes

## Migration execution order

The repository's schema is built by numbered SQL migrations. On a new PostgreSQL database, apply the migrations in order and stop immediately if any statement fails:

1. `001_users.sql`
2. `002_events.sql`
3. `003_security.sql`
4. `004_files.sql`
5. `005_rooms.sql`
6. `006_room_controls.sql`
7. `007_games.sql`
8. `008_challenges.sql`
9. `009a_user_profiles_compatibility.sql`
10. `009_chat_profiles.sql`
11. `010_advertising.sql`
12. `011_payments.sql`
13. `012_admin_management.sql`
14. `013_notifications.sql`
15. `014_support.sql`
16. `015_analytics_settings.sql`
17. `016_recreation_multiplayer.sql`
18. `017_public_mini_games.sql`
19. `018_creator_live_rooms.sql`
20. `019_runtime_support.sql`
21. `020_guest_public_chat.sql`
22. `021_guest_live_room_participants.sql`
23. `022_creator_host_presence.sql`
24. `023_guest_seat_reservation.sql`
25. `024_advertiser_request_ownership.sql`
26. `025_guest_room_account_link.sql`
27. `026_notification_preference_enforcement.sql`
28. `027_seed_admin_roles.sql`
29. `028_advertising_review_payment_fields.sql`
30. `029_registered_presence.sql`
31. `030_user_reports.sql`
32. `031_guest_chat_account_links.sql`
33. `032_challenge_participants.sql`
34. `033_recreation_quiz_catalog.sql`

The compatibility migration `009a` is deliberately executed after `004_files.sql` and before `009_chat_profiles.sql). All references to `users(id)` use BIGINT.

### Existing Neon database

Do not rerun every migration against a database that is already in use. First determine the latest migration that has already been applied successfully. Apply only the missing migrations, in order. For the guest-panel work in this update, migrations `031_guest_chat_account_links.sql` and `032_challenge_participants.sql` are new; they depend on migrations 001, 008, and 020. Migration 031 links new public-chat messages to registered profiles. Migration 032 stores guest participation in individual and team challenges. Migration 033 seeds the safe two-player trivia duel and group quiz modes into the multiplayer game catalog.

Take a verified database backup before applying schema changes. Never paste database passwords, JWT secrets, or LiveKit credentials into chat or frontend files.

## Backend

The Express entry point is the repository-root `server.js`. Install dependencies with `npm install`, configure the Render environment from `.env.example`, then run `npm start`.

Required environment variables:
- `DATABASE_URL`
- `JWT_SECRET` (at least 32 characters)
- `CLIENT_ORIGIN` (the exact frontend origin; comma-separated origins are accepted)

LiveKit server-only variables:
- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

Never expose server secrets in `config.js`, HTML, or JavaScript delivered to browsers.

## Frontend/API origin

If GitHub Pages hosts the frontend separately from the API, set `window.VIRTUAL_YALDA_API_BASE` in `config.js` to the deployed backend origin (for example, the Render service URL). Do not put secrets in `config.js`. If the same Express server serves both frontend and API, leave it empty.

## Guest features currently wired to the API

- Guest dashboard summary: live audio/video room counts, waiting-host rooms, closed rooms, unread notifications, favorites, and registered-user presence.
- Audio/video room browsing and joining, room chat, polls, call controls, and post-room feedback.
- Public chat. New messages are associated with the registered account so the sender's display name can open their public profile. Older chat messages created before migration 031 may not have a profile link.
- Public profiles, privacy controls, comments, reactions, favorites, user reports, report history, and an interactive guest walkthrough.
- Notification list, read/unread state, and notification preferences.
- Mini-game score submission, personal bests/recent history, and online leaderboards.
- Hafez fortune activity with short public-domain verses and a non-scored reflective reading.
- Collaborative story rooms: create a story, join a public story, add turn-based contributions, and close a story you own.
- Multiplayer trivia rooms: create a two-player duel or a 3–30 player group quiz, join a waiting room, submit answers, and see server-calculated scores.
- Published individual/team challenges: browse, join, save answers, and submit final answers. Challenge creation and publishing are handled by the blogger workflow and must exist before guests can see a challenge.

## Verification

GitHub Actions runs JavaScript syntax checks and applies the complete migration sequence to a clean PostgreSQL service. A green workflow verifies fresh-database migration compatibility; it does not prove that the production Neon database has received the migrations or that all browser/device flows have been manually tested.

