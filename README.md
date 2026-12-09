# Richard AI Studio

AI studio for teachers worldwide. Generators for lesson plans, DLPs, slides, worksheets, quizzes, flash cards, reports, ESL activities, games, ebooks, Excel plans and parent letters. Pictures, AI video and a voice tutor. Every national and international curriculum is selectable.

## Plans
- **Free:** 15 generations, 10 AI videos and 150 chat messages a month, and 20 voice messages a day. A Free account starts automatically the first time an email signs in.
- **Pro:** $199 a year. Unlimited generations and pictures.
- **Premium:** $499 a year. Everything in Pro, unlimited video and voice, and the live voice tutor.

## Run locally
    npm install
    cp .env.example .env   # add GEMINI_API_KEY and/or ANTHROPIC_API_KEY
    npm start              # http://localhost:10000
    npm test               # syntax checks and smoke test (no API keys needed)

## Keys that switch features on
- **Text generators and chat:** GEMINI_API_KEY or ANTHROPIC_API_KEY.
- **Pictures, slide pictures, AI video and live voice:** GEMINI_API_KEY (the Gemini image and Veo models must be enabled for the key). Veo video needs a paid Gemini API plan; set VEO_MODEL if the video model name changes.
- **Upgrades:** STRIPE_SECRET_KEY, STRIPE_PRICE_PRO, STRIPE_PRICE_PREMIUM, STRIPE_WEBHOOK_SECRET and APP_URL. The Stripe webhook must point at /api/stripe-webhook.

## Teaching aids
Lesson plans, DLPs, slides, worksheets, quizzes, notes, flash cards, rubrics, test papers, reading passages, stories, games, projects, ESL material, ebooks, Excel plans, parent letters, report remarks, display designs, unit plans, exit tickets, graphic organisers, bingo, word walls, spelling lists, certificates and board games. Every item can be made alone or in one prompt.

## Pages
- `/` studio: class-card flow, one-prompt box with file upload, AI video, plans and the curriculum catalogue.
- `/voice.html` voice tutor: browser speech (free) and live voice (Premium).
- `/chat.html` AI chat with file upload.

## Exports
- **PDF:** headings, lists, tables and lesson pictures on A4.
- **Word (.docx) and Excel (.xlsx):** structured content.
- **PowerPoint (.pptx):** seven font and colour designs (Modern sans, Classic serif, Bold impact, Friendly rounded, Elegant, Minimal, Playful for kids) and a picture on each slide that has an image prompt.

## Limits
- Accounts, usage and plans are held in memory and reset when the server restarts. Permanent accounts need a database.
- Generated files are deleted from the server after about two hours.
- Word and PowerPoint uploads are not read yet; save them as PDF.
- Curriculum names are for orientation. Confirm standard codes against the official syllabus.
