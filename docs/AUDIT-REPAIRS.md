# Richard AI Studio — audit and repair notes

## Changes in this repair build
- Added the four missing backend modules: `lib/auth.js`, `lib/mail.js`, `lib/store.js`, and `lib/classes.js`.
- Implemented PostgreSQL account, session, library, action-token, classroom, assignment, submission, and messaging operations against `db/schema.sql`.
- Added scrypt password hashing and timing-safe verification; random session/action tokens are hashed before storage.
- Replaced the old email-only homepage sign-in flow with password-based login and registration using `/api/login` and `/api/register`.
- Persisted the bearer session token in browser storage and used it for account, generation, upload, chat, billing, and video-status requests.
- Updated AI chat to authenticate with the bearer token.
- Published the voice tutor page under `public/` and added its server-side `/api/voice-chat` endpoint. Speech recognition and speech synthesis remain browser-provided features.

## Required Render environment
- `DATABASE_URL` — PostgreSQL connection string. Keep the existing database; do not create a replacement.
- `GEMINI_API_KEY` and/or `ANTHROPIC_API_KEY` — at least one AI provider.
- `APP_URL` — public Render URL.
- Stripe variables only if paid checkout is enabled.
- Mail variables only if confirmation/reset email is enabled.

## Verification
- `npm test` checks the existing server/AI/text syntax scripts.
- Additional `node --check` checks were run against every `lib/*.js`, `public/app.js`, and `public/shared/text.js`.
- Live PostgreSQL, Gemini, Stripe, email delivery, browser microphone permissions, and Render deployment cannot be verified without the user's live service credentials and environment.

## Important
Do not upload `.env`, API keys, database passwords, or Stripe secrets to GitHub. Preserve the existing Render database and take a database backup before deploying.
