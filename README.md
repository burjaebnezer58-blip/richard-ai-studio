# Richard AI Studio

Richard AI Studio is an AI-powered teaching and learning workspace for educators. It supports lesson plans, Daily Lesson Plans (DLPs), worksheets, notes, quizzes, assessments, flashcards, presentations, ESL resources, classroom activities and other teaching materials.

## Project structure

```text
richard-ai-studio/
├── .github/workflows/       # Continuous integration
├── db/                      # Database schema
├── docs/                    # Project notes, change history and audits
├── lib/                     # AI providers, authentication and data access
├── public/                  # Live website files served to the browser
│   └── shared/              # Shared browser-side utilities
├── scripts/                 # Smoke tests and maintenance scripts
├── archive/                 # Retained legacy pages and imported files
│   ├── legacy-pages/        # Older page versions; not served by the app
│   ├── external-runner/     # Retained external runner files
│   └── imported-assets/     # Unclassified downloaded assets and CSS
├── server.js                # Express application and API endpoints
├── package.json             # Dependencies and npm scripts
├── package-lock.json        # Locked dependency versions
├── render.yaml              # Render deployment blueprint
├── .env.example             # Environment variable template
└── .gitignore               # Files excluded from Git
```

## Main folders

- **public/** contains the active website. Keep browser-facing HTML, CSS, JavaScript and images here.
- **lib/** contains server-side modules for AI, authentication, classes, email and database storage.
- **db/** contains SQL schema and database-related files.
- **scripts/** contains automated checks and maintenance scripts.
- **docs/** contains project documentation, audits and change notes.
- **archive/** stores older or imported files for reference. Archived files are not part of the active website.

## Run locally

```bash
npm install
cp .env.example .env
# Add your provider keys and other required values to .env
npm start
```

The app listens on port 10000 by default.

## Tests

```bash
npm test
```

The test command runs JavaScript syntax checks and the project smoke test.

## Environment configuration

Use `.env.example` as the template. Never commit real API keys, passwords, session secrets, database URLs or payment secrets. Configure production and staging secrets in their hosting environment.

Common settings include:

- `GEMINI_API_KEY` and/or `ANTHROPIC_API_KEY` for AI features.
- `DATABASE_URL` for PostgreSQL.
- `SESSION_SECRET` for session security.
- `APP_URL` for the deployed application URL.
- Stripe keys and price IDs when billing is enabled.

## Deployment

The application is deployed on Render. The staging service follows the staging branch; production follows `main`. Test changes on staging before approving any production release.

## File organisation rules

1. Keep active website files inside `public/`.
2. Put reusable server-side modules inside `lib/`.
3. Put SQL files inside `db/`.
4. Put tests and maintenance scripts inside `scripts/`.
5. Put documentation inside `docs/`.
6. Keep old experiments and downloaded reference files inside `archive/`.
7. Do not commit `.env`, secrets, generated downloads or uploaded user files.
8. Before moving or renaming an active file, update and test every import, URL and deployment reference.
