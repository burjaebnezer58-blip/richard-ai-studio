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
