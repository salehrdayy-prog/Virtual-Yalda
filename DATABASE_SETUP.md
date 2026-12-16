# Virtual Yalda — database and deployment notes

## Migration execution order

Run these SQL files against a fresh PostgreSQL database in this exact order, stopping immediately on the first error:

1. 001_users.sql
2. 002_events.sql
3. 003_security.sql
4. 004_files.sql
5. 005_rooms.sql
6. 006_room_controls.sql
7. 007_games.sql
8. 008_challenges.sql
9. 009a_user_profiles_compatibility.sql
10. 009_chat_profiles.sql
11. 010_advertising.sql
12. 011_payments.sql
13. 012_admin_management.sql
14. 013_notifications.sql
15. 014_support.sql
16. 015_analytics_settings.sql
17. 016_recreation_multiplayer.sql
18. 017_public_mini_games.sql
19. 018_creator_live_rooms.sql
20. 019_runtime_support.sql
21. 020_guest_public_chat.sql
22. 021_guest_live_room_participants.sql

The compatibility migration 009a is deliberately executed after 004_files.sql (so uploaded_files exists) and before 009_chat_profiles.sql.

All references to users(id) use BIGINT. uploaded_files.id is BIGINT; public_id values and independent entity IDs may remain UUID.

## Backend

The Express entry point is the repository-root server.js. Install dependencies with npm install, configure .env from .env.example, then run npm start.

Required environment variables:
- DATABASE_URL
- JWT_SECRET (at least 32 characters)
- CLIENT_ORIGIN (the exact frontend origin; comma-separated origins are accepted)

Migration 019 creates the `virtual_yalda` schema and the two runtime tables used by the current API: `presence_sessions` and `advertising_requests`.

The backend currently supports temporary guest entry by display name, presence heartbeat, advertising request intake, and health checks. Blogger registration/login and the designed product features are not implemented yet; the API rejects blogger role elevation through guest entry.

## Frontend/API origin

If GitHub Pages hosts the frontend separately from the API, set window.VIRTUAL_YALDA_API_BASE in config.js to the deployed backend origin (for example, https://your-service.onrender.com). Do not put secrets in config.js. If the same Express server serves both frontend and API, leave it empty.

## Verification

GitHub Actions runs JavaScript syntax checks and applies every migration to a clean PostgreSQL service. A green workflow verifies fresh-database migration compatibility; it does not prove production database migration safety or full application feature readiness.

Never run schema migrations against a production database without a verified backup and a reviewed migration plan.


## Public guest chat (migration 020)

After deploying the backend update, run `020_guest_public_chat.sql` once in the same Neon database used by Render. This creates `virtual_yalda.guest_chat_messages`, which stores messages for temporary display-name guest sessions without changing the registered-user chat tables. The public chat API is `GET/POST /api/chat/messages`; messages are limited to 1,000 characters and rate-limited. Do not run any other migration again.


## LiveKit host and guest access

Configure these server-only Render environment variables after creating the LiveKit project:
- LIVEKIT_URL
- LIVEKIT_API_KEY
- LIVEKIT_API_SECRET

Never put LiveKit API credentials in frontend files or send them in chat. Migration 021 adds a separate participant table for temporary UUID guest sessions; it deliberately does not force temporary guests into the registered users table. Run only 021_guest_live_room_participants.sql once after reviewing the schema and confirming a database backup. Guest seats are retained while a participant heartbeat is current and expire after 60 seconds without a heartbeat. Guest tokens are subscribe-only; guests cannot publish microphone or camera tracks in this initial stage.
