# Richard AI Studio

Teacher toolkit with 18 generators (lesson plans, DLPs, slides, worksheets, quizzes, rubrics, flash cards, ESL activities and games, ebooks, Excel plans, parent letters, and more), an AI chat with file upload, a voice tutor, and a Premium AI video generator.

## Choose your AI model
Every text generator, the chat and the voice tutor work with either **Gemini** or **Claude**. The model switch sits above the resource picker. Options that are not configured are greyed out. Pictures, AI video and live voice use Gemini.

## Run locally
    npm install
    cp .env.example .env   # add at least one API key
    npm start              # http://localhost:10000
    npm test               # parser tests (no API keys needed)

## Deploy (Render)
Build command: `npm install`. Start command: `npm start`. Health check: `/health`. Set `GEMINI_API_KEY` and/or `ANTHROPIC_API_KEY` in the environment.

## Exports
- **Word (.docx):** headings, bullets, numbered items and tables are kept as real Word structures.
- **PDF:** headings, lists and tables laid out on A4 with page numbers. Lesson pictures are appended as pages.
- **Excel (.xlsx):** each `SHEET n:` in the output becomes a worksheet with a styled, frozen header row. Other output becomes one "Content" sheet.
- **PowerPoint (.pptx):** the slide outline becomes a designed deck with speaker notes, a "Try it" activity bar, and up to four Gemini pictures.

## Limits to know about
- PDF uses a built-in Latin font. To show Arabic or other scripts, set `PDF_FONT_PATH` to a TTF file.
- Accounts and monthly usage counts are kept in memory and reset when the server restarts. A database is needed for permanent accounts.
- Generated files are deleted from the server after about two hours.
