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
