# Changes in this version (15.1.0)

## Fixes
- The voice tutor page was saved without its extension (`public/voice`), so `/voice.html` returned 404. It is now `public/voice.html`.
- Removed the unused `public/app.js`, which called login, register and project endpoints the server does not have.
- Moved stray duplicate pages, hashed stylesheets and downloads to `archive/`. The server only serves `public/`, so the live site is unchanged.

## Tests
- Added `scripts/smoke.mjs`, which starts the server with no API keys and checks the pages, health check, plans, PowerPoint themes, the no-key error and unknown addresses. `npm test` now passes.

## Still open (not in this version)
- Sign-in is by email only, with no password. Anyone who knows an email can use that account.
- Accounts, usage and subscriptions are held in memory and reset on restart. The database schema is not connected.
- No student accounts, assignments or progress tracking.

# Changes in this version (15.0.0)

## Voice removed from every file
- The old root-level copies of the studio and chat pages (which still linked to the voice tutor) moved to `archive/`. The server only serves `public/`, so the live site is unchanged.

## Materials library on this device
- Every result has a "Save to library" button (class-card flow and one-prompt results).
- The new My library section lists saved items with View, Copy text and Delete. Up to 100 items are kept.
- Saved items are stored in this browser (localStorage). They are not sent to the server and are not visible to anyone else. Clearing browser data or changing device removes them.
- A database library (available on any device after sign-in) needs real accounts with passwords first. Accounts are currently just an email address, so a server library keyed by email would let anyone with that email read the materials.

## Every resource type in the picker
- Eight resource types the server already made were missing from the picker: unit plan, exit tickets, graphic organisers, bingo game, word wall, spelling list and dictation, certificates, and board game. They now appear as options in the class-card flow, alongside the original 21.
- Plan copy now says 29 resource types.
- `npm test` checks that the picker and the server list the same resource types, so they cannot drift apart again.

## Make AI video from any lesson
- Lesson plans, DLPs, slides, notes and unit plans now show a "Make AI video" button when they contain a VIDEO PROMPT line.
- The button uses the existing video job, so it counts toward the monthly video allowance and shows progress until the MP4 is ready.
- Works in the class-card flow and in the one-prompt box.

## Tests and fixes
- `scripts/smoke.mjs` added, so `npm test` runs checks that pass without any API keys.
- Fixed the Pro plan wording that was left with a stray " ." after the voice text was removed.

## Voice tutor removed
- The voice tutor page, its links on the studio and error pages, and the `/voice`, `/voice/` and `/voice-tutor` addresses are gone.
- `/api/voice-chat` (daily voice limits) and the live voice WebSocket (`/live`, Gemini Live) are removed.
- Voice lines are gone from the Free, Pro and Premium plan lists. `LIVE_MODEL` is no longer used.

## Subject rules for every generator
- Maths: formulas and equations in standard notation, numbered worked steps with reasons, units, and a check of the answer.
- Chemistry: correct formulas and balanced equations with state symbols, step-by-step mole and concentration calculations, and a safety note for practicals.
- Physics: SI units with step-by-step calculations.
- Biology: correct scientific names, definitions, every diagram label named, and processes as numbered stages.
- General science: observations and fair tests, with labelled diagrams.
- Every subject: VISUAL PROMPT lines for maps, timelines, diagrams and pictures.
- Lesson plans, DLPs, slides, notes and unit plans end with a VIDEO PROMPT line for a 60-second animated teaching video on the topic.

# Changes in this version (14.0.0)

## PowerPoint downloads and pictures fixed
- Downloads start from a link in the page. Browsers were blocking the old pop-up after the file was made, so PowerPoint, PDF, Word and Excel files often did not open. A visible "Download file" link stays on the page too.
- Pictures on slides no longer fail silently. If none are made, the page says why: GEMINI_API_KEY is missing, the key or quota is not valid, image generation is not enabled, or the service could not be reached.
- Slides without an Image prompt get a picture prompt built from their title and bullets, so more slides get pictures.

## Voice tutor fixed
- `/voice.html` was returning 404: the page was saved as `public/voice` with no extension. It is now `public/voice.html`, self-contained (no missing stylesheet).
- Browser voice no longer sends the current message twice to the AI.
- `/voice`, `/voice/` and `/voice-tutor` now open the voice tutor. Unknown page addresses show a readable "Page not found" page with links to the studio, voice tutor and chat.
- The voice tutor page has a "Before you start" note: sign-in, free browser voice, Premium live voice, daily limit for your plan.

## AI video: clear errors and more robust results
- Video start and status errors now say what to do ("Veo needs a Gemini key with billing and access to the video model", "The video was blocked by the safety filter", "Gemini quota used up"). Raw details go to the server log.
- Handles Veo results that come back as file bytes as well as as a download link.
- A single failed status check no longer ends the job; polling gives up after five failures in a row.
- Make sure the video model is enabled for your key: set `VEO_MODEL` if Google renames it.

## Eight new teaching aids
- Unit plan (scheme of work), exit tickets, graphic organisers, bingo game with cards and calling list, word wall, spelling list and dictation, certificates of achievement, and printable board game.
- Each one is in the outputs list and in the one-prompt router, so "make a bingo game and a word wall for Grade 3 animals" works.

## Project tidy-up
- Stale root-level copies of pages, hashed stylesheets and `.download` files moved to `archive/`. The server only serves `public/`, so nothing live changed.
- `npm test` now checks the server and the smoke test. The old check pointed at a missing `catalog.js`.
- New `scripts/smoke.mjs` starts the server with no keys and checks the pages, the health check, the video and voice routes and every generator.

# Changes in this version (13.0.0)

## Five times the allowance; pictures and video in every create
- Free limits: 15 generations a month (pictures and illustrations count), 10 AI videos a month, 150 chat messages a month and 20 voice messages a day.
- Create flow: "Add pictures and illustrations to each item" is on by default, so each lesson, worksheet and slide set gets its own pictures. "Also make a short AI video on this topic" adds a video to the same run.
- Pro includes pictures and illustrations on every output. Premium keeps unlimited video and voice.

## Studio home page redesigned
- Professional layout: navigation bar, hero with account card and usage meters, feature strip, six-step workspace with a live selection summary, one-prompt section, AI video, plans and curriculum sections.
- The old design is removed. Old root-level pages and hashed stylesheets are in `archive/`.
- Shared stylesheet at `public/shared/studio.css`, used by the studio and voice pages.

## Every national and international curriculum
- `public/shared/catalog.js`: 197 countries, named national systems and boards for 60+ countries, and 20 international programmes (IB, Cambridge, Edexcel, AQA, OCR, IPC, Montessori, Reggio Emilia, Waldorf, High/Scope, Forest School and more).
- The syllabus list changes with the chosen country.

## Fixes
- **AI video:** the page starts the job and checks its status until the MP4 is ready, then plays it. The file is downloaded with the API key.
- **Pictures:** the picture option works in the class-card flow and in the one-prompt box. Pictures use the picture ideas the AI writes into the material. If none are created, the page says why (GEMINI_API_KEY missing, or image generation not enabled).
- **Voice tutor:** `/voice.html` now exists. Browser voice (speech in and out) is free. Live voice is for Premium.
- **Report, Remarks and Display design outputs:** these were missing on the server and failed with "Unknown generator". Added.
- **Download PDF:** the button had no handler. It works now.
- **Script stopped early:** a missing element no longer stops the page.

## Plans and subscriptions
- Plans: Free ($0, starts automatically), Pro ($199 a year), Premium ($499 a year).
- Checkout records the chosen plan, so Premium is no longer granted as Pro.
- Subscription changes and cancellations update the plan through the Stripe webhook.
- "Manage subscription" opens the Stripe customer portal for paying users.

## PowerPoint designs and pictures
- Seven font and colour designs: Modern sans, Classic serif, Bold impact, Friendly rounded, Elegant, Minimal and Playful for kids.
- Optional pictures on slides (up to 8 per deck), made from each slide's image prompt.
- Export PowerPoint buttons appear on every slide outline, including one-prompt results.

## Other
- Stray files and the unused billing module are in `archive/`.
- `npm test` runs syntax checks.

# Changes in this version

## Sign-in fixed
- The home page now remembers your sign-in on this device, so refreshing no longer logs you out.
- Sign-in writes `localStorage.userEmail`, which the AI Chat page reads. Before, Chat always said "sign in first" even after signing in on the home page.
- Clear status messages replace the pop-up alerts. Pressing Enter in the email box also signs in.
- Click the button again while signed in to sign out.

## Bug fixes
- Removed two debug `alert()` pop-ups that appeared on every page load.
- Fixed a corrupted CSS rule (`lashcards{` is now `.flashcards{`), so flashcard layout styles apply.

## Free AI video: 6 per month
- Free accounts get 6 AI videos per month. Pro and Premium are unlimited.
- The counter resets each month, like the other usage counters.

## Tidy-up
- Stray, duplicate and unused files (hashed CSS, `.download` files, empty files, the root-level copies of index.html and chat.html) moved to `archive/`. The server only serves `public/`, so nothing live changed.

## Free illustrations
- Free accounts get lesson and flashcard illustrations. Each request that returns pictures uses one of the 6 monthly generations.
- Flashcard illustrations previously had no limit at all. They now follow the same monthly quota.
- Pro and Premium remain unlimited.

## One prompt, only the materials asked for
- New "One prompt, all the materials you need" box on the home page.
- The AI reads the request and picks only the materials it asks for, up to 4 (for example a lesson plan and slides). If nothing specific is named, it makes a lesson plan.
- Each material counts as one generation. Free accounts see a message if the monthly limit cuts the list short.

## Upload files into the one-prompt box
- Attach up to 5 files (20 MB each): PDF, images (PNG, JPG, WebP, GIF), text, Markdown, CSV, JSON, HTML, and Excel (.xlsx).
- The attached files are used as the source material for every generated item. Files can be attached without a written request, and the app then makes a lesson plan from them.
- Word (.docx) and PowerPoint (.pptx) files are not read yet. The page says which files could not be read.
- Uploaded files are deleted from the server as soon as they are read.

## Curriculum and country
- New "Curriculum and country" card on the home page. It lists national and regional systems grouped by region (India, Gulf and Middle East, Africa, Asia and Pacific, Europe, Americas) and international programmes (IB, Cambridge, Edexcel, AQA, OCR, Montessori, Reggio Emilia).
- Teachers can also choose "Other" and type any syllabus or board name.
- The choice is remembered on the device and sent with every generation, so all plans, slides and worksheets follow it.
- If the one-prompt request names a curriculum or country and the picker is empty, the app uses that.
- The AI aligns to the curriculum by name. It does not check exact standard codes; teachers should confirm codes against the official syllabus.

## Make materials: class cards (replaces Start here)
- The home page now has a "Make materials" panel with tap-to-select steps:
  1. Class (Nursery to Grade 12)
  2. Subject
  3. Topic from a short list, or typed in
  4. Output (DLP, lesson plan, worksheet, quiz, slides, flash cards, notes, test paper)
- Then press **Create**. The syllabus and country are set in the same panel.
- The full generator form below still works for every other material type.

## Class-card flow: advanced options
- **AI topic suggestions:** after choosing a class and subject, press "Suggest topics with AI" to get 12 topics that follow the chosen syllabus. You can still type your own topic.
- **Recent setups:** the last 5 setups appear at the top of the panel. Tap one to refill class, subject, topic and outputs.
- **Several outputs at once:** tap more than one output (for example DLP and worksheet), then Create. Each output is made in turn and appears below, and each one counts toward the monthly limit.
- Not included yet: saving materials to an account (needs accounts and a database) and illustrations inside the lesson plan.

## New home page layout
- Navy header with navigation, Sign in and Create account buttons.
- Hero section with the headline, a checklist, and a sign-in card on the right.
- Strip of eight feature shortcuts.
- Three sections: Powerful AI Tools, Flexible Plans (Free, Pro, Premium) and Global Learning.
- Trust bar at the bottom.
- Upgrade buttons open the Stripe checkout page (needs Stripe keys set on Render).
- The teaching tools are below the new sections, unchanged.

## Simplified home page
- The old manual form (subject, topic, grade, Generate, downloads, flash-card pictures), the one-prompt box and the video section are now inside a collapsed "Advanced" section. Tap it to open them.
- The main page now shows the selection flow: class, subject, topic, output, then Create.

## Lesson details by selection
- New "Lesson details" step after the topic: tap lesson length (30, 45 or 60 minutes), language level (Beginner to Advanced), class size (Small, Medium or Large), and student needs (None, ESL, Visual learners, Learning difficulties, Gifted, Mixed ability).
- These choices are used when you press Create, and they're remembered with recent setups.

## Everything by choice
- Country is now a dropdown of common countries. Choose "Other" to type one.
- Number of activities is a choice (3, 5, 10, 15 or 20).
- Activity types are tap-to-select (Games, Songs and rhymes, Reading, Writing, Speaking, Group work, Pair work, Hands-on activity, Project, Role play, Quiz, Story).
- Free text remains only for: an own topic not in the list, optional extra notes, the AI video description, and the one-prompt request box.

## Advanced form uses dropdowns
- Subject, topic, grade, lesson length, language level, class size, student needs and number of activities are all dropdowns in the Advanced section.
- Topic options follow the chosen subject, with "Other" to type a topic.

## Fewer buttons
- Removed the duplicate **Generate** button from the Advanced section. The **Create** button in the selection flow does the same job.
- Create now saves its results, so the Download PDF, Word, Excel and PPT buttons work on what was just made.
