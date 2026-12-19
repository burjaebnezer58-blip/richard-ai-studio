# Richard AI Studio

AI studio for teachers worldwide. Generators for lesson plans, DLPs, slides, worksheets, quizzes, flash cards, reports, ESL activities, games, ebooks, Excel plans and parent letters. Pictures, AI video and subject rules for maths, chemistry, physics and biology. Every national and international curriculum is selectable.

## Plans
- **Free:** 15 generations and 150 chat messages a month. No AI video (Veo video costs the owner money). A Free account starts automatically the first time an email signs in.
- **Pro:** $199 a year. Unlimited generations and pictures.
- **Premium:** $499 a year. Everything in Pro and unlimited AI video.

## Run locally
    npm install
    cp .env.example .env   # add GEMINI_API_KEY and/or ANTHROPIC_API_KEY
    npm start              # http://localhost:10000
    npm test               # syntax checks and smoke test (no API keys needed)

## Accounts and database
- Sign-in uses an email and password. Passwords are stored as salted scrypt hashes; sessions last 30 days and are stored as hashes.
- Set `DATABASE_URL` to a PostgreSQL connection string. The schema in `db/schema.sql` is applied automatically at start-up.
- Without `DATABASE_URL` the app still runs for development, but accounts and usage are lost on restart.
- Sign-in and API calls are rate-limited per IP address.

## Classes, quizzes, messages and account emails
- Quizzes are auto-marked on the server; reports and messages are on the class page.
- Once MAIL_PROVIDER is set, AI tools need a confirmed email address.
- Teachers: `/classes.html`. Students: `/student.html` (class code and first name only).
- Account emails (password reset, email confirmation): set `MAIL_PROVIDER` to `postmark` (with `POSTMARK_TOKEN`) or `sendgrid` (with `SENDGRID_API_KEY`), and `MAIL_FROM`.
- `PRO_VIDEO_LIMIT` sets the monthly AI video allowance for Pro (default 10).
- Classes, assignments and password reset need `DATABASE_URL`.

## Keys that switch features on
- **Text generators and chat:** GEMINI_API_KEY or ANTHROPIC_API_KEY.
- **Pictures, slide pictures and AI video:** GEMINI_API_KEY (the Gemini image and Veo models must be enabled for the key). Veo video needs a paid Gemini API plan; set VEO_MODEL if the video model name changes.
- **Upgrades:** STRIPE_SECRET_KEY, STRIPE_PRICE_PRO, STRIPE_PRICE_PREMIUM, STRIPE_WEBHOOK_SECRET and APP_URL. The Stripe webhook must point at /api/stripe-webhook.

## Teaching aids
Lesson plans, DLPs, slides, worksheets, quizzes, notes, flash cards, rubrics, test papers, reading passages, stories, games, projects, ESL material, ebooks, Excel plans, parent letters, report remarks, display designs, unit plans, exit tickets, graphic organisers, bingo, word walls, spelling lists, certificates and board games. Every item can be made alone or in one prompt.

## Pages
- `/` studio: class-card flow, one-prompt box with file upload, AI video, plans and the curriculum catalogue.
- `/chat.html` AI chat with file upload.

## Exports
- **PDF:** headings, lists, tables and lesson pictures on A4.
- **Word (.docx) and Excel (.xlsx):** structured content.
- **PowerPoint (.pptx):** seven font and colour designs (Modern sans, Classic serif, Bold impact, Friendly rounded, Elegant, Minimal, Playful for kids) and a picture on each slide that has an image prompt.

## Limits
- Saved materials are stored per account in the database (up to 300 items).
- Students, assignments and progress tracking are not built yet.
- Generated files are deleted from the server after about two hours.
- Word and PowerPoint uploads are not read yet; save them as PDF.
- Curriculum names are for orientation. Confirm standard codes against the official syllabus.
