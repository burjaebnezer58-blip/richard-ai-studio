import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import multer from "multer";
import { fileURLToPath } from "url";
import Stripe from "stripe";
import PptxGenJS from "pptxgenjs";
import PDFDocument from "pdfkit";
import { Document, Packer, Paragraph, TextRun, ImageRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType } from "docx";
import ExcelJS from "exceljs";
import * as AI from "./lib/ai.js";
import * as Store from "./lib/store.js";
import { hashPassword, verifyPassword, newToken, hashToken } from "./lib/auth.js";
import { cleanGeneratedText, parseBlocks, parseSheets, sanitizeSheetName } from "./public/shared/text.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, "public");
const DOWNLOADS = path.join(__dirname, "downloads");
const UPLOADS = path.join(__dirname, "uploads");
[DOWNLOADS, UPLOADS].forEach(d => fs.mkdirSync(d, { recursive: true }));


function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `richard_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000${secure}`);
}
function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", "richard_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0");
}
function sessionToken(req) {
  const raw = req.headers.cookie || "";
  const item = raw.split(";").map(x=>x.trim()).find(x=>x.startsWith("richard_session="));
  return item ? decodeURIComponent(item.slice("richard_session=".length)) : "";
}
async function authenticatedEmail(req) {
  const token = sessionToken(req);
  return token ? await Store.findSessionEmail(hashToken(token)) : "";
}

const app = express();
const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
const upload = multer({ dest: UPLOADS, limits: { fileSize: 20 * 1024 * 1024, files: 5 } });

// Stripe needs the raw body, so this route is registered before express.json().
// Stripe customer id -> email, filled at checkout so later subscription events can find the user.
const planForPrice = priceId => (priceId && priceId === process.env.STRIPE_PRICE_PREMIUM ? "premium" : "pro");
app.post("/api/stripe-webhook", express.raw({ type: "application/json" }), async (req, res) => {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(503).json({ error: "Billing is not configured." });
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (e) {
    console.error(e);
    return res.status(400).json({ error: "Invalid Stripe webhook signature." });
  }
  try {
    if (event.type === "checkout.session.completed") {
      const s = event.data.object;
      const email = String(s.customer_details?.email || s.customer_email || s.metadata?.email || "").toLowerCase();
      if (email) {
        const u = await Store.getCurrentAccount(email);
        if (!u) throw new Error("Stripe checkout account was not found.");
        u.plan = s.metadata?.plan === "premium" ? "premium" : "pro";
        u.usage = 0;
        u.stripeCustomer = s.customer || null;
        u.stripeSubscription = s.subscription || null;
        await Store.updateAccount(u);
      }
    } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const sub = event.data.object;
      const u = await Store.findAccountByStripeCustomer(sub.customer);
      if (u) {
        const active = event.type !== "customer.subscription.deleted" && ["active", "trialing"].includes(sub.status);
        u.plan = active ? planForPrice(sub.items?.data?.[0]?.price?.id) : "free";
        u.stripeSubscription = active ? sub.id : null;
        await Store.updateAccount(u);
      }
    }
    res.json({ received: true });
  } catch (e) {
    console.error(e);
    res.status(500).end();
  }
});

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true }));

// Resolve the signed-in identity from the HttpOnly session cookie.
// Only account entry points and public metadata remain accessible without a session.
const publicApiPaths = new Set([
  "/api/register", "/api/login", "/api/me", "/api/logout",
  "/api/auth", "/api/plans", "/api/providers", "/api/ppt-themes"
]);
app.use(async (req, res, next) => {
  if (!req.path.startsWith("/api/") || publicApiPaths.has(req.path)) return next();
  try {
    req.authEmail = await authenticatedEmail(req);
  } catch (error) {
    console.error("Session lookup failed:", error.message);
    return res.status(503).json({ error: "Sign-in service is temporarily unavailable. Please try again." });
  }
  if (!req.authEmail) return res.status(401).json({ error: "Please sign in to continue." });
  next();
});
app.use(express.static(PUBLIC, {
  etag: true,
  maxAge: 0,
  setHeaders: res => res.setHeader("Cache-Control", "no-cache")
}));

// ---------- plans and persistent PostgreSQL account usage ----------
const plans = {
  free: { monthlyLimit: 15, chatLimit: 150, videoLimit: 10 },
  pro: { monthlyLimit: Infinity, chatLimit: Infinity, videoLimit: Infinity },
  premium: { monthlyLimit: Infinity, chatLimit: Infinity, videoLimit: Infinity }
};
const canGenerate = u => u.plan !== "free" || u.usage < plans.free.monthlyLimit;
const emailOf = req => String(req.authEmail || "").toLowerCase().trim();
const validEmail = e => e.includes("@") && e.length <= 254;
const publicUser = u => ({
  email: u.email,
  plan: u.plan,
  usage: u.usage,
  limit: plans[u.plan].monthlyLimit,
  chatUsage: u.chatUsage,
  chatLimit: plans[u.plan].chatLimit,
  videoUsage: u.videoUsage || 0,
  videoLimit: plans[u.plan].videoLimit
});
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });

// Remove generated downloads and uploads older than two hours so the free host disk never fills up.
setInterval(() => {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const dir of [DOWNLOADS, UPLOADS]) {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      try { if (fs.statSync(p).mtimeMs < cutoff) fs.unlinkSync(p); } catch {}
    }
  }
}, 15 * 60 * 1000).unref();

// ---------- pages and health ----------
app.get("/", (req, res) => res.sendFile(path.join(PUBLIC, "index.html")));
app.get("/chat.html", (req, res) => res.sendFile(path.join(PUBLIC, "chat.html")));
app.get("/health", async (req, res) => {
  res.json({
    ok: true,
    model: process.env.GEMINI_MODEL || "not configured",
    database: process.env.DATABASE_URL ? "configured" : "not configured",
    timestamp: new Date().toISOString()
  });
});

app.get("/api/providers", (req, res) => res.json(AI.providerStatus()));


app.post("/api/register", async (req, res) => {
  try {
    const email = String(req.body?.email || "").toLowerCase().trim();
    const password = String(req.body?.password || "");
    const name = String(req.body?.name || "").trim().slice(0, 100);

    if (!validEmail(email)) return fail(res, 400, "Enter a valid email.");
    if (password.length < 10) return fail(res, 400, "Password must be at least 10 characters.");

    if (await Store.findAccount(email)) return fail(res, 409, "An account with this email already exists.");

    const account = await Store.createAccount({
      email, name, passwordHash: hashPassword(password), period: new Date().toISOString().slice(0, 7)
    });

    const token = newToken();
    await Store.createSession(hashToken(token), email);
    setSessionCookie(res, token);

    res.status(201).json({
      user: publicUser({ ...account, plan: account.plan || "free" })
    });
  } catch (e) {
    if (e?.code === "23505") return fail(res, 409, "An account with this email already exists.");
    console.error("Registration failed:", e);
    fail(res, 500, "Registration could not be completed.");
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const email = String(req.body?.email || "").toLowerCase().trim();
    const password = String(req.body?.password || "");
    if (!validEmail(email) || !password) return fail(res, 400, "Enter your email and password.");

    const account = await Store.getCurrentAccount(email);
    if (!account || !verifyPassword(password, account.passwordHash)) {
      return fail(res, 401, "Incorrect email or password.");
    }

    const token = newToken();
    await Store.createSession(hashToken(token), email);
    setSessionCookie(res, token);

    res.json({ user: publicUser({ ...account, plan: account.plan || "free" }) });
  } catch (e) {
    console.error("Login failed:", e);
    fail(res, 500, "Login could not be completed.");
  }
});

app.get("/api/me", async (req, res) => {
  try {
    const email = await authenticatedEmail(req);
    if (!email) return fail(res, 401, "Please sign in.");
    const account = await Store.getCurrentAccount(email);
    if (!account) return fail(res, 401, "Account not found.");
    res.json({ user: publicUser({ ...account, plan: account.plan || "free" }) });
  } catch (e) {
    console.error("Session check failed:", e);
    fail(res, 500, "Could not check your session.");
  }
});

app.post("/api/logout", async (req, res) => {
  try {
    const token = sessionToken(req);
    if (token) await Store.deleteSession(hashToken(token));
    clearSessionCookie(res);
    res.json({ success: true });
  } catch (e) {
    console.error("Logout failed:", e);
    clearSessionCookie(res);
    fail(res, 500, "Logout could not be completed.");
  }
});

app.post("/api/auth", async (req, res) => {
  try {
    const email = await authenticatedEmail(req);
    if (!email) return fail(res, 401, "Please sign in.");
    const account = await Store.getCurrentAccount(email);
    if (!account) return fail(res, 401, "Account not found.");
    res.json({ user: publicUser({ ...account, plan: account.plan || "free" }) });
  } catch (e) {
    console.error("Authentication check failed:", e);
    fail(res, 500, "Could not check authentication.");
  }
});

app.get("/api/plans", (req, res) => res.json({
  plans: [
    {
      id: "free", name: "Free", price: 0, period: "forever", highlight: false,
      tagline: "Try the studio",
      features: [
        "15 generations per month, including pictures and illustrations",
        "10 AI videos per month",
        "150 AI chat messages per month",
        "All 29 resource types with the class-card flow",
        "Pictures and illustrations added to lessons, slides and worksheets",
        "Download as PDF, Word, Excel and PowerPoint"
      ]
    },
    {
      id: "pro", name: "Pro", price: 199, period: "per year", highlight: true,
      tagline: "For teachers who create every week",
      features: [
        "Unlimited generations",
        "Unlimited pictures and flashcard illustrations",
        "AI chat with file uploads",
        "PDF, Word, Excel and PowerPoint downloads",
        "Full curriculum catalogue (national and international)",
        "Ebooks and printable packs"
      ]
    },
    {
      id: "premium", name: "Premium", price: 499, period: "per year", highlight: false,
      tagline: "For schools and power users",
      features: [
        "Everything in Pro",
        "Unlimited AI video generation",
        "Priority support"
      ]
    }
  ]
}));

app.post("/api/create-checkout", async (req, res) => {
  try {
    if (!stripe) return fail(res, 500, "Stripe is not configured.");
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 401, "Please sign in.");
    const priceId = req.body?.plan === "premium" ? process.env.STRIPE_PRICE_PREMIUM : process.env.STRIPE_PRICE_PRO;
    if (!priceId) return fail(res, 400, "Stripe Price ID missing.");
    const origin = req.headers.origin || process.env.APP_URL || "http://localhost:10000";
    const s = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer_email: email,
      line_items: [{ price: priceId, quantity: 1 }],
      metadata: { plan: req.body?.plan === "premium" ? "premium" : "pro", email },
      subscription_data: { metadata: { plan: req.body?.plan === "premium" ? "premium" : "pro", email } },
      success_url: `${origin}/?upgrade=success&email=${encodeURIComponent(email)}`,
      cancel_url: `${origin}/?upgrade=cancelled`
    });
    res.json({ checkoutUrl: s.url });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not start Stripe checkout.");
  }
});

app.post("/api/billing-portal", async (req, res) => {
  try {
    if (!stripe) return fail(res, 503, "Billing is not configured yet.");
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 400, "Sign in first.");
    const account = await Store.getCurrentAccount(email);
    const customer = account?.stripeCustomer;
    if (!customer) return fail(res, 400, "No subscription found for this email yet.");
    const origin = req.headers.origin || process.env.APP_URL || "http://localhost:10000";
    const session = await stripe.billingPortal.sessions.create({ customer, return_url: `${origin}/#plans` });
    res.json({ url: session.url });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not open subscription management.");
  }
});

// ---------- generators ----------

const generators={
"lesson-plan":d=>`Create a complete, classroom-ready professional lesson plan for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Duration: ${d.duration}; Language level: ${d.language}; Student needs: ${d.needs}. Include curriculum learning objectives and measurable success criteria, prior knowledge, materials/TLM, a timed warm-up, step-by-step teacher actions and student actions, explicit teaching, guided practice, collaborative and individual activities, differentiation/support and extension, formative assessment with sample questions, closure/plenary, homework, and teacher reflection. Include at least 3 practical engaging activities with instructions, grouping, timing and materials. Suggest 2-3 relevant classroom picture/diagram ideas and include separate lines beginning VISUAL PROMPT: with detailed safe image descriptions suitable for the age group. Format as polished headings and numbered sections.`,
"dlp":d=>`Create a complete professional Daily Lesson Plan for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Duration: ${d.duration}. Include curriculum outcomes, measurable objectives, success criteria, prior knowledge, subject matter, teaching-learning materials with picture/diagram suggestions, a timed procedure in a table with Teacher Activity and Student Activity columns, at least 3 engaging classroom activities, differentiation, assessment questions, assignment, cross-curricular links, and teacher reflection. Add 2-3 separate VISUAL PROMPT: lines for relevant classroom visuals.`,
"slides":d=>`Create a visually rich, classroom-ready 10-12 slide PowerPoint outline for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Keep each slide concise (maximum 4 short bullets), age-appropriate and curriculum-aligned. Include: engaging title slide, learning objectives, prior-knowledge hook, clear teaching/explanation, worked examples, 2 interactive student activities, check-for-understanding, recap and exit ticket. For every slide use exactly this structure:\nSLIDE [number]\nTitle: [short title]\nBullets: [3-4 concise bullet lines]\nSpeaker notes: [teacher explanation and prompts]\nImage prompt: [specific relevant illustration/photo/diagram description; no text in image]\nActivity: [student task or write None]. Use a consistent visual story and avoid overcrowding.`, 
"notes":d=>`Create simple student notes for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include key vocabulary, explanations, examples, summary, and fill-in-the-blank practice.`,
"flashcards":d=>`Create 12 educational flash cards for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. For each card use:\nCARD [number]\nFront:\nBack:\nImage prompt:`,
"rubric":d=>`Create a detailed four-level rubric for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Task: ${d.task||"Classroom assessment"}. Use Excellent, Good, Developing, Needs Improvement. Include criteria, points, and student-friendly descriptions.`,
"question-paper":d=>`Create a 10-20 question assessment for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include multiple choice, true/false, matching, fill-in-the-blank, short answer, and one extended-response question. Include an answer key and marking guide.`,
"esl-activities":d=>`Create five ESL/classroom activities for Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Include warm-up, vocabulary, speaking, reading/writing, and a game. Include instructions and answer keys.`,
"esl-games":d=>`Create ${d.count||10} engaging ESL games and classroom activities for:\nTopic: ${d.topic}\nGrade: ${d.grade}\nEnglish level: ${d.language}\nClass size: ${d.classSize}\nLesson length: ${d.duration}\nStudent needs: ${d.needs}\nRequested activity types: ${d.task||"vocabulary, speaking, listening, reading, writing, grammar, and classroom games"}\n\nFor EACH activity include:\n\nACTIVITY [number]\nTitle:\nType:\nObjective:\nMaterials:\nTime:\nClass arrangement:\nTeacher instructions:\nStudent instructions:\nExample:\nDifferentiation:\nAssessment:\nAnswer key:\nPrintable worksheet:\n\nMake the activities fun, interactive, age-appropriate, inclusive, and suitable for mixed abilities. Include bingo, matching, memory, board game, role-play, Find Someone Who, spelling race, guessing game, story-ordering, and gap-fill activities where appropriate. Use simple language. Do not copy copyrighted material.`,
"ebook":d=>`Create a complete original educational ebook. Title: ${d.title}; Subject: ${d.subject}; Topic: ${d.topic}; Audience: ${d.audience}; Reading level: ${d.level}; Chapters: ${d.chapters}. Include introduction, all chapters, conclusion, glossary, practice questions, and answer key. Use headings, examples, and simple language. Do not copy copyrighted text.`,
"excel-sheet":d=>`Create an educational Excel workbook plan for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}.\n\nReturn:\n\nSHEET 1: ${d.topic}\nColumn headers: Item, Description, Example, Notes\nProvide 15-25 rows.\n\nSHEET 2: Practice\nColumn headers: Question, Option A, Option B, Option C, Option D, Correct Answer, Explanation\nProvide 10-20 rows.\n\nSHEET 3: Vocabulary\nColumn headers: Word, Meaning, Example Sentence, Image Prompt\nProvide 15-25 rows.`,
"worksheet":d=>`Create a printable worksheet for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include name/date fields, instructions, 10-20 questions, and an answer key.`,
"quiz":d=>`Create a 10-question multiple-choice quiz for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include four options, correct answers, and explanations.`,
"reading":d=>`Create an original reading passage and comprehension activities for Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Include vocabulary, 8-12 questions, discussion questions, and an answer key.`,
"story":d=>`Create an original, age-appropriate educational story for Topic: ${d.topic}; Grade: ${d.grade}. Include title, beginning, middle, end, moral, vocabulary, and 5 comprehension questions.`,
"game":d=>`Create a classroom game for Topic: ${d.topic}; Grade: ${d.grade}. Include objective, materials, rules, teacher instructions, student instructions, examples, and assessment ideas.`,
"project":d=>`Create a classroom project for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include objective, materials, steps, timeline, presentation ideas, rubric, and extension activity.`,
"parent-letter":d=>`Create a professional parent letter about Topic: ${d.topic} for Grade: ${d.grade}.`,
"report":d=>`Create a professional end-of-term progress report template for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include learner detail fields, the key learning outcomes for this topic, a four-level performance scale with clear descriptors (Excellent, Good, Developing, Needs support), a subject comment bank of 10 comments, a targets section and a short parent summary. Keep the language professional and neutral.`,
"remarks":d=>`Create 12 teacher report-card remarks for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Write one set of remarks for each of four levels: Excellent, Good, Developing and Needs improvement. Each remark is 1 to 2 sentences, specific to the topic, positive in tone, and ends with one next step for the learner. Use [Name] and [He/She] placeholders where needed.`,
"design":d=>`Create a classroom display or poster design brief for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Include the learning goal, a layout described section by section, a colour palette with hex codes suited to the age group, the exact short text to print, 2 to 3 picture ideas as VISUAL PROMPT: lines, and tips for making it interactive.`,
"unit-plan":d=>`Create a complete unit plan (scheme of work) for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Lesson length: ${d.duration}. Include: a unit overview, a big question, the learning outcomes, and a lesson-by-lesson table with the columns Lesson, Focus, Main activity, Resources and Assessment (6 to 10 rows). Then add key vocabulary, a formative and summative assessment plan, differentiation for English learners, students who need support, and extension learners, cross-curricular links, and a resources list.`,
"exit-ticket":d=>`Create 5 exit tickets (quick end-of-lesson checks) for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Each exit ticket has 3 questions of increasing difficulty, an answer key, and a one-line "if most students get this wrong, re-teach by..." note. Start each ticket with Name and Date lines so it can be printed.`,
"graphic-organiser":d=>`Create 3 printable graphic organisers for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Choose suitable formats such as a Venn diagram, KWL chart, T-chart, flow chart, cause-and-effect map or story map. Draw each one as a markdown table with clear row and column headings and leave the answer cells empty. Give a short instruction for students and a model answer for the teacher under each organiser.`,
"bingo":d=>`Create a printable bingo game for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Give: 24 key words or short phrases with no repeats; a teacher calling list with the clue or definition for each word; and 6 different 5 by 5 bingo cards, each shown as a markdown table with a FREE space in the middle. Use only words from the list on the cards.`,
"word-wall":d=>`Create a classroom word wall for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Give 15 key words in a markdown table with the columns Word, Meaning (kid-friendly), Part of speech, Example sentence, Memory tip and Visual. Under the table, write one VISUAL PROMPT: line for each word that teaches its meaning.`,
"spelling-list":d=>`Create a spelling list and dictation for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Give 12 words, each with a syllable break and a dictation sentence, and a common spelling mistake to watch for. Then add a 5-sentence dictation passage, a 10-item practice activity (unscramble, missing letters or word search clues) and an answer key.`,
"certificate":d=>`Create 6 printable certificates of achievement for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}. Each certificate has a title, a one-sentence citation that names the achievement, lines for [Student Name], [Teacher Name], [Date] and [School], and a short encouraging message. Use these awards: Excellent effort, Most improved, Creative thinker, Helpful teammate, Star learner and Problem solver. Keep the wording simple enough for the grade.`,
"board-game":d=>`Create a printable board game for Subject: ${d.subject}; Topic: ${d.topic}; Grade: ${d.grade}; Language level: ${d.language}. Include the objective, number of players, materials, and rules. Give a 20-square track as a markdown table with the columns Square, Type and Prompt, where each prompt is a question, action or challenge on the topic, plus at least 3 special squares (Go back, Skip, Bonus). Add a question bank of 15 questions with answers, the winning condition, and one VISUAL PROMPT: line for the board design.`
};


const GEN_SYSTEM = `You are Richard AI Studio, a senior teacher, curriculum specialist, assessment designer and professional educational publisher.

NON-NEGOTIABLE QUALITY STANDARD:
Create a finished, publication-quality teaching resource that a teacher can use immediately. Do not return a rough draft, generic notes, an outline in place of the requested resource, filler text, or explanations about what could be created. Follow the teacher's exact request first. Never change the requested resource type. Preserve every stated requirement, including grade, subject, topic, curriculum, language, quantity, duration, difficulty, audience, page/slide count, activities, and answer-key instructions. If requirements conflict, prioritise the most explicit and most recent instruction. If a detail is missing, make a sensible age-appropriate choice without inventing official curriculum standards.

PROFESSIONAL PRESENTATION:
Use a clear title and logical section hierarchy. Keep headings consistent, paragraphs concise, instructions easy to scan, tables aligned and readable, and numbering consistent. Use clean classroom-ready wording, correct spelling and grammar, accurate terminology, meaningful examples, and appropriate white space. Avoid repeated content, vague directions, clutter, decorative symbols, and unnecessary introductions. Make every activity actionable: state what learners do, what the teacher does when relevant, and what materials are needed. Use age-appropriate language and progressively varied challenge.

RESOURCE-SPECIFIC COMPLETION:
A worksheet must be a printable student sheet with name/date fields, clear instructions, varied topic-specific questions, adequate response space cues, and a separate answer key when requested or appropriate.
A lesson plan or DLP must include measurable objectives, success criteria, resources, timed teaching stages, teacher and learner actions, guided and independent practice, differentiation, assessment, closure and follow-up.
A PowerPoint must be a genuine slide-by-slide presentation, not an essay: concise on-slide content, logical sequence, examples, interaction, recap, and useful speaker notes.
Student notes must teach the topic fully with definitions, explanations, worked examples where relevant, and a concise recap.
Flashcards must have distinct front/back content and a useful visual idea on each card.
Quizzes and question papers must have unambiguous questions, balanced difficulty, clear marks where relevant, and a checked answer key.
For any other requested resource, provide all components normally needed to use it in class.

ACCURACY REVIEW:
Ensure every question has enough information to answer, answer keys match the questions, examples are correct, numbering and counts match the request, terminology is consistent, and material suits the specified grade. Do not claim curriculum alignment beyond what is supported by the supplied information.

VISUAL INSTRUCTIONS:
For lesson plans, DLPs, notes, worksheets, ebooks, stories, reading passages, ESL activities, games and projects, include 2-4 clearly written VISUAL PROMPT: lines where illustrations genuinely improve learning.
For PowerPoint slides, include one Image prompt: line for every slide.
For flashcards, include one Image prompt: line for every card.
Every visual must directly teach the exact topic, be age-appropriate, and match the surrounding content. Specify labels and essential details for diagrams. Avoid unrelated decoration. Never claim a picture has been generated when only a written prompt has been provided.

Return only the finished requested resource content. Do not include process commentary or claim that quality checks were performed.`;
const CHAT_SYSTEM = "You are Richard AI Studio, a helpful AI teaching assistant for teachers. Answer clearly and helpfully. You can discuss lesson planning, classroom management, assessments, ESL activities, games, subjects, and educational resources. When a file is provided, analyze it accurately and answer questions about it. Do not invent facts that are not supported by an uploaded file.";

// Outputs that get a teaching-video prompt (a VIDEO PROMPT: line the teacher can turn into an AI video).
const VIDEO_OUTPUTS = new Set(["lesson-plan", "dlp", "slides", "notes", "unit-plan"]);

// Subject rules added to every generator prompt: correct formulas and notation for maths, chemistry and physics,
// labelled diagrams for biology, and a teaching-video prompt for the main lesson outputs.
function subjectRules(d, type) {
  const subject = String(d.subject || "").toLowerCase();
  const s = subject || String(d.topic || "").toLowerCase();
  const rules = [];
  if (/math|algebra|geometr|trigonom|calculus|arithmetic|statistic|fraction|decimal|measure|number/.test(s)) rules.push(
    "MATHEMATICS: write every formula, equation and expression in standard notation on its own line (for example Area = length x width, or 3x + 5 = 20). Show each worked example as numbered steps with the reason for each step, state units, and finish with a check of the answer. Use VISUAL PROMPT: lines for number lines, place-value charts, shapes, graphs and bar models, with the exact numbers to show."
  );
  if (/chem/.test(s)) rules.push(
    "CHEMISTRY: write chemical formulas and balanced equations correctly (for example 2H2 + O2 -> 2H2O), add state symbols (s), (l), (g) or (aq) where useful, and show mole and concentration calculations step by step. Give a safety note for any practical. Use VISUAL PROMPT: lines for apparatus set-ups, particle diagrams, bonding and periodic table trends."
  );
  if (/physic|force|motion|electric|circuit|magnet|energy|wave/.test(s)) rules.push(
    "PHYSICS: write formulas with SI units (for example v = d / t), show each calculation step by step with its units, and use VISUAL PROMPT: lines for force diagrams, circuit diagrams, ray diagrams and graphs."
  );
  if (/biolog|cell|plant|animal|human body|ecolog|anatomy|genetic|life science/.test(s)) rules.push(
    "BIOLOGY: use correct scientific names and terms, each with a short definition. Name every label on a diagram (for example a plant cell: cell wall, nucleus, chloroplast, vacuole). Show life cycles and processes as numbered stages. Use one VISUAL PROMPT: line for each diagram, listing the labels to draw."
  );
  if (/science/.test(s) && !/chem|physic|biolog/.test(s)) rules.push(
    "SCIENCE: explain each idea with an observation or fair test, define key terms, and use VISUAL PROMPT: lines for labelled diagrams and experiment set-ups."
  );
  rules.push("EVERY SUBJECT: use VISUAL PROMPT: lines for maps, timelines, diagrams or pictures that teach the topic directly, and keep examples accurate for the stated grade.");
  if (VIDEO_OUTPUTS.has(type)) rules.push(
    "TEACHING VIDEO: finish with one VIDEO PROMPT: line describing a 60-second animated teaching video for this exact topic. Describe the scenes in order, the diagrams or formulas to animate, and a one or two sentence narration. Keep it accurate and age-appropriate."
  );
  return "\n\nSUBJECT RULES\n" + rules.join("\n");
}

function curriculumContext(d, type = d.type) {
  return `\n\nGLOBAL CURRICULUM CONTEXT\nCountry/Region: ${d.country || "Not specified"}\nCurriculum/Board: ${d.curriculum || "Not specified"}\nGrade/Level: ${d.grade || "Not specified"}\nSubject: ${d.subject || "Not specified"}\nAcademic year: ${d.academicYear || "Not specified"}\nUse only learning outcomes and syllabus details that can be supported. Do not invent official standards, codes, page numbers or curriculum requirements. If exact syllabus alignment cannot be verified from the supplied details, label it as a suggested alignment and ask the teacher to confirm against the official syllabus.\n\nOUTPUT QUALITY RULES\nWrite polished, complete, teacher-ready content. Use meaningful headings and readable numbered sections. Do not output raw Markdown heading markers (#, ##, ###), bold markers (**), code fences, HTML tags, or decorative symbols. Use plain-text headings on their own lines. Avoid repeating headings or adding irrelevant dates/timestamps. Keep content practical, specific and age-appropriate.` + subjectRules(d, type);
}

// Picture ideas written by the AI in the generated text (VISUAL PROMPT: or Image prompt: lines).
function visualPrompts(text) {
  const out = [];
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:VISUAL PROMPT|Image prompt)\s*:\s*(.+)$/i);
    if (m && m[1].trim().length > 12) out.push(m[1].trim().slice(0, 900));
  }
  return out;
}
const pictureRequest = p => `Create a high-quality, age-appropriate classroom teaching visual. ${p}. Clean composition, accurate educational depiction, attractive colors, landscape 4:3 framing. Do not include words, labels, watermark, logos or borders.`;

// Runs a promise-returning function over items with a fixed concurrency so image batches finish quickly.
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      try { results[i] = await fn(items[i], i); } catch (e) { console.error(e); results[i] = null; }
    }
  });
  await Promise.all(workers);
  return results;
}

app.post("/api/generate", async (req, res) => {
  try {
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 401, "Please sign in.");
    const user = await Store.getCurrentAccount(email);
    if (!user) return fail(res, 401, "Account not found. Please sign in again.");
    if (!canGenerate(user)) return fail(res, 402, "Free plan limit reached. Please upgrade.", { upgrade: true });
    const generator = generators[req.body.type];
    if (!generator) return fail(res, 400, "Unknown generator.");
    const provider = AI.resolveProvider(req.body.provider);
    if (!provider) return fail(res, 503, "No AI provider is configured. Add GEMINI_API_KEY or ANTHROPIC_API_KEY.");

    const prompt = `${generator(req.body)}${curriculumContext(req.body, req.body.type)}`;
    const raw = await AI.generateText({ provider, system: GEN_SYSTEM, messages: [{ role: "user", text: prompt }], maxTokens: 8192 });
    const text = cleanGeneratedText(raw);
    if (!text) return fail(res, 502, "The AI returned an empty response. Please try again.");
    if (user.plan === "free") user.usage++;
    await Store.updateAccount(user);
    res.json({ result: text, provider, usage: user.usage, limit: plans[user.plan].monthlyLimit });
  } catch (e) {
    console.error(e);
    fail(res, 500, e.message && /not configured/.test(e.message) ? e.message : "AI generation failed. Please try again.");
  }
});


// Zero-cost, self-contained SVG illustrations; no external image service or API key required.
function fallbackIllustration(prompt) {
  const title = String(prompt || "Classroom visual").replace(/[&<>"]/g, "").split(/[.!?]/)[0].slice(0, 72) || "Classroom visual";
  const street = /street|banyan|dog|school bag|rahul|india|people.*animals/i.test(prompt);
  const svg = street
    ? '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600"><rect width="900" height="600" rx="24" fill="#eaf6ff"/><rect y="390" width="900" height="210" fill="#e7d7b8"/><rect y="300" width="900" height="95" fill="#f6c77b"/><rect x="30" y="190" width="180" height="200" fill="#f2a65a"/><path d="M20 195L120 125L220 195Z" fill="#b94f42"/><rect x="55" y="230" width="42" height="55" fill="#bde5f5"/><rect x="145" y="230" width="42" height="55" fill="#bde5f5"/><path d="M655 390V195" stroke="#80502c" stroke-width="28"/><path d="M660 210C560 185 555 95 640 90C650 15 785 30 785 105C875 110 865 225 775 225C745 275 670 260 660 210Z" fill="#3b9b58"/><circle cx="355" cy="245" r="35" fill="#9b5b36"/><path d="M320 285Q355 265 390 285L405 390H305Z" fill="#e34f63"/><path d="M325 385L315 455M385 385L398 455" stroke="#334155" stroke-width="20" stroke-linecap="round"/><path d="M470 420Q485 380 525 400L555 425L540 450H485Z" fill="#b77945"/><circle cx="535" cy="400" r="23" fill="#b77945"/><path d="M540 380L550 360L560 390" fill="#8d5836"/><rect x="405" y="310" width="58" height="72" rx="12" fill="#2878c8"/><path d="M418 310Q434 285 450 310" fill="none" stroke="#174d87" stroke-width="8"/><rect x="24" y="24" width="852" height="55" rx="14" fill="#fff"/><text x="48" y="59" font-family="Arial" font-size="24" font-weight="bold" fill="#17324d">' + title + '</text><g font-family="Arial" font-size="20" font-weight="bold" fill="#17324d" stroke="#334155" stroke-width="3"><path d="M350 205L290 130H245M540 385L570 300H600M435 310L475 250H510M700 130L780 55H825" fill="none"/><rect x="130" y="100" width="135" height="42" rx="10" fill="#fff"/><text x="147" y="128" stroke="none">Person</text><rect x="565" y="255" width="105" height="42" rx="10" fill="#fff"/><text x="582" y="283" stroke="none">Animal</text><rect x="470" y="205" width="125" height="42" rx="10" fill="#fff"/><text x="488" y="233" stroke="none">Thing</text><rect x="760" y="25" width="110" height="42" rx="10" fill="#fff"/><text x="777" y="53" stroke="none">Place</text></g><text x="35" y="555" font-family="Arial" font-size="17" fill="#334155">Boy • dog • school bag • banyan tree • street</text></svg>'
    : '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600"><rect width="900" height="600" rx="24" fill="#f0f6ff"/><rect x="30" y="28" width="840" height="70" rx="16" fill="#fff"/><text x="60" y="72" font-family="Arial" font-size="27" font-weight="bold" fill="#243b70">' + title + '</text><circle cx="450" cy="300" r="118" fill="#dbeafe" stroke="#4778c7" stroke-width="6"/><text x="450" y="290" text-anchor="middle" font-family="Arial" font-size="27" font-weight="bold" fill="#1e3a8a">LEARN</text><text x="450" y="330" text-anchor="middle" font-family="Arial" font-size="18" fill="#334155">Explore the key idea</text><g font-family="Arial" text-anchor="middle" font-size="22" font-weight="bold" fill="#24446e"><rect x="90" y="190" width="180" height="105" rx="18" fill="#fff" stroke="#7c9bd2" stroke-width="3"/><text x="180" y="250">Understand</text><rect x="630" y="190" width="180" height="105" rx="18" fill="#fff" stroke="#7c9bd2" stroke-width="3"/><text x="720" y="250">Examples</text><rect x="90" y="390" width="180" height="105" rx="18" fill="#fff" stroke="#7c9bd2" stroke-width="3"/><text x="180" y="450">Practise</text><rect x="630" y="390" width="180" height="105" rx="18" fill="#fff" stroke="#7c9bd2" stroke-width="3"/><text x="720" y="450">Remember</text></g><g stroke="#4778c7" stroke-width="5" fill="none"><path d="M330 260L270 245M570 260L630 245M330 365L270 430M570 365L630 430"/></g></svg>';
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

// ---------- one prompt -> only the outputs the teacher asks for ----------
const ROUTE_TYPES = {
  "lesson-plan": "a full lesson plan",
  "dlp": "a daily lesson plan (DLP)",
  "slides": "a slide deck / PowerPoint outline",
  "notes": "student notes",
  "flashcards": "flash cards",
  "rubric": "a rubric",
  "question-paper": "a test or question paper",
  "worksheet": "a printable worksheet",
  "quiz": "a multiple-choice quiz",
  "reading": "a reading passage with comprehension questions",
  "story": "a story",
  "game": "a classroom game",
  "project": "a classroom project",
  "esl-activities": "ESL activities",
  "esl-games": "ESL games",
  "ebook": "an ebook",
  "excel-sheet": "an Excel plan",
  "parent-letter": "a parent letter",
  "report": "a progress report template",
  "remarks": "report-card remarks",
  "design": "a classroom display or poster design",
  "unit-plan": "a unit plan or scheme of work",
  "exit-ticket": "exit tickets (quick end-of-lesson checks)",
  "graphic-organiser": "graphic organisers",
  "bingo": "a bingo game with cards and a calling list",
  "word-wall": "a word wall of key vocabulary",
  "spelling-list": "a spelling list and dictation",
  "certificate": "certificates of achievement",
  "board-game": "a printable board game"
};
const ROUTER_SYSTEM = `You read a teacher's request and decide which teaching materials they are asking for.
Reply with JSON only, no preamble, no Markdown. Use this shape:
{"subject":"","topic":"","grade":"","duration":"","country":"","curriculum":"","types":[]}
"types" must contain only keys from this list, and only the ones the request asks for or clearly needs:
${Object.entries(ROUTE_TYPES).map(([k, v]) => `"${k}" = ${v}`).join("\n")}
If the request names no specific material, use ["lesson-plan"]. Use "country" and "curriculum" only if the request names them; otherwise leave them empty. Never return more than 4 types.`;

function parseRouterJson(raw) {
  const text = String(raw || "").replace(/```json|```/gi, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

// Turns one uploaded file into something the AI can read. Returns null for unsupported types.
const SMART_TEXT_EXT = new Set([".txt", ".md", ".csv", ".tsv", ".json", ".html", ".htm", ".xml"]);
const SMART_IMAGE_EXT = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
async function fileForAI(f) {
  const name = f.originalname;
  const ext = path.extname(name).toLowerCase();
  const buf = fs.readFileSync(f.path);
  if (SMART_TEXT_EXT.has(ext)) return { name, mime: "text/plain", data: buf.toString("base64") };
  if (ext === ".pdf") return { name, mime: "application/pdf", data: buf.toString("base64") };
  if (SMART_IMAGE_EXT[ext]) return { name, mime: SMART_IMAGE_EXT[ext], data: buf.toString("base64") };
  if (ext === ".xlsx") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const lines = [];
    wb.eachSheet(ws => {
      lines.push(`SHEET: ${ws.name}`);
      ws.eachRow(row => {
        lines.push(row.values.slice(1).map(v => (v && typeof v === "object") ? (v.text ?? v.result ?? "") : (v ?? "")).join("\t"));
      });
    });
    return { name, mime: "text/plain", data: Buffer.from(lines.join("\n")).toString("base64") };
  }
  return null;
}

const smartUpload = (req, res, next) => upload.array("files", 5)(req, res, err => {
  if (err) return fail(res, 400, err.code === "LIMIT_FILE_SIZE" ? "Each file must be 20 MB or smaller." : "Could not read the uploaded files.");
  next();
});

app.post("/api/smart-generate", smartUpload, async (req, res) => {
  const uploaded = req.files || [];
  try {
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 400, "Sign in first.");
    const user = await Store.getCurrentAccount(email);
    if (!user) return fail(res, 401, "Account not found. Please sign in again.");
    const prompt = String(req.body.prompt || "").trim().slice(0, 3000);

    // Read the uploads into memory, then delete the temporary copies.
    const attachments = [];
    const rejected = [];
    for (const f of uploaded) {
      const a = await fileForAI(f).catch(() => null);
      if (a) attachments.push(a); else rejected.push(f.originalname);
    }
    cleanupUploads(uploaded);

    if (prompt.length < 5 && !attachments.length) {
      return fail(res, 400, "Describe what you need, or attach a file, for example a PDF of your notes.");
    }
    if (!attachments.length && !prompt) return fail(res, 400, "Describe what you need.");
    const request = prompt || "Make the teaching materials I need from the attached file(s).";

    const provider = AI.resolveProvider(req.body.provider);
    if (!provider) return fail(res, 503, "No AI provider is configured. Add GEMINI_API_KEY or ANTHROPIC_API_KEY.");

    // 1. Decide which outputs the request asks for.
    const routed = parseRouterJson(await AI.generateText({
      provider, system: ROUTER_SYSTEM, messages: [{ role: "user", text: request, files: attachments }], maxTokens: 512
    }));
    // Explicit material names in the teacher's own prompt take priority over
    // the AI router, so a worksheet request cannot silently become a lesson plan.
    const explicitTypes = [];
    const addIf = (re, type) => { if (re.test(request) && generators[type]) explicitTypes.push(type); };
    addIf(/\\bworksheets?\\b/i, "worksheet");
    addIf(/\\b(?:pptx?|power\\s*points?|slide\\s*decks?)\\b/i, "slides");
    addIf(/\\b(?:lesson\\s*plans?|teaching\\s*plans?)\\b/i, "lesson-plan");
    addIf(/\\bDLPs?\\b/i, "dlp");
    addIf(/\\bflash\\s*cards?\\b/i, "flashcards");
    addIf(/\\bquizzes?\\b/i, "quiz");
    addIf(/\\bquestion\\s*papers?|test\\s*papers?\\b/i, "question-paper");
    addIf(/\\b(?:student\\s*)?notes\\b/i, "notes");
    addIf(/\\brubrics?\\b/i, "rubric");
    const requested = Array.isArray(routed?.types) ? routed.types.filter(t => generators[t]) : [];
    let types = [...new Set(explicitTypes.length ? explicitTypes : requested)].slice(0, 4);
    if (!types.length) types = ["lesson-plan"];

    // 2. Respect the free monthly limit, one generation per output.
    const remaining = user.plan === "free" ? Math.max(0, plans.free.monthlyLimit - user.usage) : Infinity;
    if (remaining === 0) return fail(res, 402, "Free plan limit reached. Please upgrade.", { upgrade: true });
    const skipped = types.slice(remaining);
    types = types.slice(0, remaining);

    // 3. Make each output from the request and the attached files (two at a time).
    const d = {
      subject: routed?.subject || "", topic: routed?.topic || request, grade: routed?.grade || "",
      country: String(req.body.country || routed?.country || "").slice(0, 100),
      curriculum: String(req.body.curriculum || routed?.curriculum || "").slice(0, 200),
      duration: routed?.duration || "", language: "English", classSize: "", needs: "",
      count: 10, task: request, title: routed?.topic || request, audience: routed?.grade || "",
      level: "English", chapters: 5, purpose: request
    };
    const sourceNote = attachments.length
      ? "Use the attached file(s) as the main source material. Keep their facts, names and wording where they fit the request.\n\n"
      : "";
    const results = await mapLimit(types, 2, async type => {
      const raw = await AI.generateText({
        provider,
        system: GEN_SYSTEM,
        messages: [{ role: "user", text: `${sourceNote}TEACHER'S EXACT REQUEST (follow every instruction):\n${request}\n\nCreate the requested ${ROUTE_TYPES[type]} as a complete, classroom-ready resource. Do not substitute another resource type. Preserve the requested topic, grade, subject, curriculum, quantity, difficulty, layout, activities and any other constraints. If a detail is not specified, make a sensible age-appropriate choice.\n\nResource structure:\n${generators[type](d)}${curriculumContext(d, type)}`, files: attachments }],
        maxTokens: 8192
      });
      if (user.plan === "free") user.usage++;
      return { type, label: ROUTE_TYPES[type], result: cleanGeneratedText(raw) };
    });

    // mapLimit records individual failures as null; stop cleanly before processing visuals.
    if (results.some(r => !r || !r.result)) {
      cleanupUploads(uploaded);
      return fail(res, 503, "Gemini is temporarily busy. Please wait a minute and try Create materials again.");
    }

    // Generate real topic-specific images for the requested materials. Never substitute a generic SVG.
    let images = [];
    let imageError = "";
    if (String(req.body.illustrations || "") === "1") {
      if (!AI.gemini) {
        imageError = "Materials were created, but real illustrations need GEMINI_API_KEY on the server.";
      } else {
        const visualJobs = results.slice(0, 3).map(item => {
          const prompts = visualPrompts(item.result);
          const prompt = (prompts[0] || `A colorful, child-friendly educational illustration explaining ${d.topic} for ${d.grade} students; resource: ${item.label}.`).slice(0, 900);
          return { item, prompt };
        });
        const generated = await mapLimit(visualJobs, 2, async job => {
          try { return await AI.generateImage(pictureRequest(job.prompt)); }
          catch (error) { console.error("Smart material illustration failed:", error); return null; }
        });
        visualJobs.forEach((job, index) => {
          job.item.images = generated[index] ? [{ prompt: job.prompt, imageUrl: generated[index], kind: "illustration" }] : [];
          images.push(...job.item.images);
        });
        const made = images.length;
        if (!made) imageError = "Materials were created, but no real illustrations were returned. Check the Gemini image model, API quota and billing. No placeholder pictures were inserted.";
        else if (made < visualJobs.length) imageError = `${made} of ${visualJobs.length} requested illustrations were generated. Missing pictures were not replaced with placeholders.`;
      }
    }

    await Store.updateAccount(user);
    res.json({
      images,
      imageError,
      understood: { subject: d.subject, topic: d.topic, grade: d.grade, country: d.country, curriculum: d.curriculum },
      attached: attachments.map(a => a.name),
      rejected,
      results: results.filter(r => r.result),
      skipped: skipped.map(t => ROUTE_TYPES[t]),
      usage: user.usage,
      limit: plans[user.plan].monthlyLimit
    });
  } catch (e) {
    console.error(e);
    cleanupUploads(uploaded);
    fail(res, 500, "Could not create your materials. Please try again.");
  }
});

// ---------- AI topic suggestions for the class-card flow ----------
app.post("/api/suggest-topics", async (req, res) => {
  try {
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 400, "Sign in first.");
    const grade = String(req.body.grade || "").slice(0, 60);
    const subject = String(req.body.subject || "").slice(0, 80);
    if (!grade || !subject) return fail(res, 400, "Choose a class and subject first.");
    const provider = AI.resolveProvider(req.body.provider);
    if (!provider) return fail(res, 503, "No AI provider is configured. Add GEMINI_API_KEY or ANTHROPIC_API_KEY.");
    const country = String(req.body.country || "").slice(0, 100);
    const curriculum = String(req.body.curriculum || "").slice(0, 200);
    const raw = await AI.generateText({
      provider,
      system: "You are a curriculum planner. Reply with a JSON array of short topic names only. No preamble, no Markdown.",
      messages: [{ role: "user", text: `List 12 topics a teacher would teach in ${subject} for ${grade}` +
        (curriculum ? `, following the ${curriculum} curriculum` : "") + (country ? ` in ${country}` : "") +
        `. Each topic must be 2 to 6 words. Return only the JSON array of strings.` }],
      maxTokens: 512
    });
    const text = String(raw || "").replace(/```json|```/gi, "");
    const start = text.indexOf("["), end = text.lastIndexOf("]");
    let topics = [];
    try { topics = JSON.parse(text.slice(start, end + 1)); } catch { topics = []; }
    topics = (Array.isArray(topics) ? topics : []).filter(t => typeof t === "string" && t.trim()).map(t => t.trim().slice(0, 80)).slice(0, 12);
    if (!topics.length) return fail(res, 502, "Could not suggest topics. Please type your own.");
    res.json({ topics });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not suggest topics. Please type your own.");
  }
});

// ---------- chat ----------
function buildMessages(history, message, files) {
  const past = (Array.isArray(history) ? history : []).slice(-12).map(h => ({
  role: h.role === "assistant" || h.role === "ai" ? "assistant" : "user",
  text: String(h.text || h.content || "").slice(0, 4000)
})).filter(h => h.text);

const attachments = files.map(f => ({
  name: f.originalname,
  mime: f.mimetype || "application/octet-stream",
  data: fs.readFileSync(f.path).toString("base64")
}));

return [...past, { role: "user", text: message, files: attachments }];
}

function cleanupUploads(files) {
  for (const f of files) { try { fs.unlinkSync(f.path); } catch {} }
}


app.post("/api/chat", upload.array("files", 5), async (req, res) => {
  const files = req.files || [];
  try {
    const email = emailOf(req);
    if (!validEmail(email)) {
      cleanupUploads(files);
      return fail(res, 400, "Sign in first.");
    }

    const message = String(req.body.message || "").slice(0, 4000).trim();
    if (!message && !files.length) {
      cleanupUploads(files);
      return fail(res, 400, "Type a message or upload a file.");
    }

    const user = await Store.getCurrentAccount(email);
    if (!user) { cleanupUploads(files); return fail(res, 401, "Account not found. Please sign in again."); }

    if (user.chatUsage >= plans[user.plan].chatLimit) {
      cleanupUploads(files);
      return fail(res, 402, "Free AI Chat limit reached. Please upgrade.", { upgrade: true });
    }

    const provider = AI.resolveProvider(req.body.provider);
    if (!provider) {
      cleanupUploads(files);
      return fail(res, 503, "No AI provider is configured.");
    }

    let history = req.body.history;
    if (typeof history === "string") {
      try {
        history = JSON.parse(history);
      } catch {
        history = [];
      }
    }

    const messages = buildMessages(
      history,
      message || "Please review the attached file(s).",
      files
    );

    const reply = await AI.generateText({
      provider,
      system: CHAT_SYSTEM,
      messages,
      maxTokens: 4096
    });

    user.chatUsage++;
    await Store.updateAccount(user);
    cleanupUploads(files);

    res.json({
      reply: reply || "I could not create a response. Please try again.",
      provider,
      usage: user.chatUsage,
      limit: plans[user.plan].chatLimit
    });
  } catch (e) {
    console.error(e);
    cleanupUploads(files);
    fail(
      res,
      500,
      e.message && /not configured/.test(e.message)
        ? e.message
        : "AI chat failed. Please try again."
    );
  }
});

   

// ---------- file exports ----------
const sanitizeName = s => String(s || "resource").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "resource";
const stamp = () => `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
const downloadUrl = name => `/downloads/${name}`;
const MAX_CONTENT = 300000;

function requireContent(req, res) {
  const content = String(req.body?.content || "");
  if (!content.trim()) { fail(res, 400, "No content provided."); return null; }
  return content.slice(0, MAX_CONTENT);
}

// ----- Word -----
function wordRunsFor(text, extra = {}) {
  // Keep **bold** emphasis out of the text; the server already strips markdown.
  return [new TextRun({ text, ...extra })];
}

function buildDocx(title, content, images = []) {
  const children = [new Paragraph({ text: title || "Document", heading: HeadingLevel.TITLE, spacing: { after: 240 } })];
  for (const b of parseBlocks(content)) {
    if (b.type === "heading") {
      children.push(new Paragraph({ children: wordRunsFor(b.text, { bold: true, color: "1E3A8A", size: 28 }), heading: HeadingLevel.HEADING_2, spacing: { before: 280, after: 120 } }));
    } else if (b.type === "bullet") {
      children.push(new Paragraph({ children: wordRunsFor(b.text), bullet: { level: 0 }, spacing: { after: 80 } }));
    } else if (b.type === "numbered") {
      children.push(new Paragraph({ children: wordRunsFor(`${b.n}. ${b.text}`), indent: { left: 360 }, spacing: { after: 80 } }));
    } else if (b.type === "table") {
      const cols = Math.max(...b.rows.map(r => r.length));
      const rows = b.rows.map((r, ri) => new TableRow({
        tableHeader: ri === 0,
        children: Array.from({ length: cols }, (_, ci) => new TableCell({
          ...(ri === 0 ? { shading: { fill: "DBEAFE" } } : {}),
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [new Paragraph({ children: wordRunsFor(r[ci] || "", { bold: ri === 0, size: 20 }) })]
        }))
      }));
      children.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
      children.push(new Paragraph({ text: "", spacing: { after: 120 } }));
    } else {
      children.push(new Paragraph({ children: wordRunsFor(b.text), spacing: { after: 120 } }));
    }
  }
  const validImages = (Array.isArray(images) ? images : []).slice(0, 4);
  validImages.forEach((dataUrl, index) => {
    const match = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);
    if (!match) return;
    try {
      const type = match[1] === "jpeg" ? "jpg" : match[1];
      children.push(new Paragraph({
        text: index === 0 ? "Lesson Visuals" : "",
        heading: index === 0 ? HeadingLevel.HEADING_2 : undefined,
        spacing: { before: 240, after: 120 }
      }));
      children.push(new Paragraph({
        children: [new ImageRun({
          data: Buffer.from(match[2], "base64"),
          transformation: { width: 520, height: 340 },
          type
        })],
        alignment: AlignmentType.CENTER,
        spacing: { after: 180 }
      }));
    } catch (error) { console.warn("Skipping invalid Word image", error.message); }
  });
  return new Document({
    creator: "Richard AI Studio",
    title: title || "Document",
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ properties: {}, children }]
  });
}

app.post("/api/generate-docx", async (req, res) => {
  try {
    const content = requireContent(req, res); if (!content) return;
    const name = `${sanitizeName(req.body.title)}-${stamp()}.docx`;
    const buffer = await Packer.toBuffer(buildDocx(req.body.title, content, req.body.images));
    fs.writeFileSync(path.join(DOWNLOADS, name), buffer);
    res.json({ downloadUrl: downloadUrl(name) });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not create Word document.");
  }
});

// ----- Excel -----
async function buildXlsx(title, content) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Richard AI Studio";
  workbook.created = new Date();
  let sheets = parseSheets(content);
  if (!sheets.length) sheets = [{ name: "Content", rows: content.split("\n").map(l => [l.trim()]).filter(r => r[0]) }];
  const used = new Set();
  for (const s of sheets) {
    const sheet = workbook.addWorksheet(sanitizeSheetName(s.name || title, used), { views: [{ state: "frozen", ySplit: 1 }] });
    const colCount = Math.max(1, ...s.rows.map(r => r.length));
    const widths = Array.from({ length: colCount }, () => 14);
    s.rows.forEach((cells, ri) => {
      const row = sheet.addRow(Array.from({ length: colCount }, (_, ci) => cells[ci] ?? ""));
      row.alignment = { wrapText: true, vertical: "top" };
      cells.forEach((c, ci) => { widths[ci] = Math.min(60, Math.max(widths[ci], String(c).length * 0.9 + 2)); });
      row.eachCell(cell => {
        cell.border = { top: { style: "thin", color: { argb: "FFCBD5E1" } }, left: { style: "thin", color: { argb: "FFCBD5E1" } }, bottom: { style: "thin", color: { argb: "FFCBD5E1" } }, right: { style: "thin", color: { argb: "FFCBD5E1" } } };
        if (ri === 0) {
          cell.font = { bold: true, color: { argb: "FF1E3A8A" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
        }
      });
    });
    widths.forEach((w, i) => { sheet.getColumn(i + 1).width = w; });
  }
  return workbook;
}

app.post("/api/generate-xlsx", async (req, res) => {
  try {
    const content = requireContent(req, res); if (!content) return;
    const workbook = await buildXlsx(req.body.title, content);
    const name = `${sanitizeName(req.body.title)}-${stamp()}.xlsx`;
    await workbook.xlsx.writeFile(path.join(DOWNLOADS, name));
    res.json({ downloadUrl: downloadUrl(name) });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not create Excel file.");
  }
});

// ----- PowerPoint -----
// Font pairings and colour palettes. Heading and body fonts are common Office fonts.
const PPT_THEMES = {
  modern:   { name: "Modern sans",      headFont: "Segoe UI Semibold", bodyFont: "Segoe UI",      cover: "12306B", accent: "2563EB", title: "173B78", text: "243247", bg: "F7F9FC", tint: "EAF2FF" },
  classic:  { name: "Classic serif",    headFont: "Georgia",           bodyFont: "Calibri",       cover: "3B2A1E", accent: "9A6B2F", title: "3B2A1E", text: "2E2A24", bg: "FBF8F2", tint: "F5EBDD" },
  bold:     { name: "Bold impact",      headFont: "Arial Black",       bodyFont: "Arial",         cover: "111827", accent: "F59E0B", title: "111827", text: "1F2937", bg: "FFFFFF", tint: "FEF3C7" },
  friendly: { name: "Friendly rounded", headFont: "Trebuchet MS",      bodyFont: "Verdana",       cover: "0F766E", accent: "F97316", title: "134E4A", text: "1F2937", bg: "F0FDFA", tint: "CCFBF1" },
  elegant:  { name: "Elegant",          headFont: "Garamond",          bodyFont: "Gill Sans MT",  cover: "1F2937", accent: "B45309", title: "1F2937", text: "374151", bg: "FFFFFF", tint: "F3F4F6" },
  minimal:  { name: "Minimal",          headFont: "Century Gothic",    bodyFont: "Calibri Light", cover: "18181B", accent: "18181B", title: "18181B", text: "3F3F46", bg: "FFFFFF", tint: "F4F4F5" },
  playful:  { name: "Playful for kids", headFont: "Tahoma",            bodyFont: "Calibri",       cover: "7C3AED", accent: "EC4899", title: "5B21B6", text: "312E81", bg: "FAF5FF", tint: "EDE9FE" }
};
// Plain-language reason when image generation fails. Raw details go to the server log only.
function pictureErrorMessage(e) {
  const raw = String(e?.message || e || "");
  if (/API_KEY_INVALID|API key not valid|\b401\b/i.test(raw)) return "Pictures were not added: the Gemini API key is not valid.";
  if (/RESOURCE_EXHAUSTED|quota|\b429\b/i.test(raw)) return "Pictures were not added: the Gemini image quota is used up. Try again later.";
  if (/PERMISSION_DENIED|billing|not enabled|not supported|\b403\b|\b404\b|NOT_FOUND/i.test(raw)) return "Pictures were not added: image generation is not enabled for this Gemini key (check billing and the IMAGE_MODEL setting).";
  if (/fetch failed|ECONNRESET|ETIMEDOUT|network/i.test(raw)) return "Pictures were not added: the image service could not be reached. Try again.";
  return "Pictures were not added: the image service returned no picture for these slides. Try again.";
}

app.get("/api/ppt-themes", (req, res) => res.json({
  themes: Object.entries(PPT_THEMES).map(([id, t]) => ({ id, name: t.name, headFont: t.headFont, bodyFont: t.bodyFont }))
}));

app.post("/api/generate-ppt", async (req, res) => {
  try {
    const { title } = req.body;
    const theme = PPT_THEMES[req.body.theme] ? req.body.theme : "modern";
    const T = PPT_THEMES[theme];
    const withImages = req.body.withImages === true || String(req.body.withImages || "") === "1";
    const slides = (Array.isArray(req.body.slides) ? req.body.slides : []).slice(0, 25).map(s => ({ ...s }));
    if (!slides.length) return fail(res, 400, "No slides provided.");

    // Pictures for up to 8 slides (Gemini only). A slide without an Image prompt gets one built from its title and bullets.
    // Every failure is recorded and reported back, so the teacher sees why a deck has no pictures.
    let pictures = 0;
    let pictureNote = "";
    if (withImages && !AI.gemini) {
      pictureNote = "Pictures were not added: GEMINI_API_KEY is not set on the server.";
    } else if (withImages) {
      const targets = slides.map((s, i) => {
        const bullets = String(s.bullets || "").replace(/\s+/g, " ").slice(0, 200);
        const prompt = String(s.imagePrompt || "").trim() || `${s.title || "Classroom topic"}: ${bullets}`;
        return { i, p: prompt.slice(0, 900) };
      }).filter(x => x.p.length > 12).slice(0, 8);
      const errors = [];
      const made = await mapLimit(targets, 3, async x => {
        try { return await AI.generateImage(pictureRequest(x.p)); }
        catch (e) { console.error("Slide picture failed:", e); errors.push(e); return null; }
      });
      targets.forEach((x, k) => { if (made[k]) { slides[x.i].imageData = made[k]; pictures++; } });
      if (!pictures) pictureNote = errors.length ? pictureErrorMessage(errors[0]) : "No pictures were returned for the slides. Try again.";
      else if (pictures < targets.length) pictureNote = `${pictures} of ${targets.length} slide pictures were made.`;
    }

    const pptx = new PptxGenJS();
    pptx.layout = "LAYOUT_WIDE";
    pptx.author = "Richard AI Studio";
    pptx.subject = "Curriculum-aligned classroom presentation";
    pptx.title = title || "Classroom Presentation";
    pptx.company = "Richard AI Studio";
    pptx.lang = "en-US";
    pptx.theme = { headFontFace: T.headFont, bodyFontFace: T.bodyFont, lang: "en-US" };
    pptx.defineSlideMaster({
      title: "RICHARD",
      background: { color: T.bg },
      objects: [
        { rect: { x: 0, y: 0, w: 13.333, h: 0.16, line: { color: T.accent, transparency: 100 }, fill: { color: T.accent } } },
        { text: { text: "RICHARD AI STUDIO", options: { x: 0.45, y: 7.18, w: 3, h: 0.18, fontFace: T.bodyFont, fontSize: 8, color: "64748B", charSpacing: 1 } } }
      ]
    });

    const cover = pptx.addSlide();
    cover.background = { color: T.cover };
    cover.addText(title || "Classroom Presentation", { x: 0.85, y: 1.65, w: 11.6, h: 1.2, fontFace: T.headFont, fontSize: 36, bold: true, color: "FFFFFF", fit: "shrink" });
    cover.addText("Learn • Explore • Practise • Reflect", { x: 0.9, y: 3.05, w: 10.8, h: 0.5, fontSize: 20, color: "FFFFFF", fontFace: T.bodyFont, transparency: 15 });
    cover.addShape(pptx.ShapeType.rect, { x: 0.9, y: 3.7, w: 1.6, h: 0.07, line: { color: T.accent, transparency: 100 }, fill: { color: T.accent } });
    cover.addText("Prepared with Richard AI Studio", { x: 0.9, y: 6.55, w: 8, h: 0.3, fontSize: 11, color: "FFFFFF", fontFace: T.bodyFont, transparency: 25 });

    slides.forEach((s, i) => {
      const slide = pptx.addSlide("RICHARD");
      slide.addText(s.title || `Slide ${i + 1}`, { x: 0.55, y: 0.42, w: 12.15, h: 0.65, fontFace: T.headFont, fontSize: 26, bold: true, color: T.title, margin: 0, fit: "shrink" });
      slide.addShape(pptx.ShapeType.line, { x: 0.58, y: 1.18, w: 12.0, h: 0, line: { color: T.accent, width: 1.4 } });
      const bullets = String(s.bullets || "").split("\n").map(x => x.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean).slice(0, 5);
      const hasImage = typeof s.imageData === "string" && s.imageData.startsWith("data:image/");
      const textW = hasImage ? 6.25 : 11.9;
      const runs = bullets.length
        ? bullets.map(t => ({ text: t, options: { bullet: { indent: 17 }, breakLine: true, paraSpaceAfter: 13 } }))
        : [{ text: "Add key teaching points", options: { bullet: { indent: 17 } } }];
      slide.addText(runs, { x: 0.72, y: 1.52, w: textW, h: 4.85, fontFace: T.bodyFont, fontSize: 20, color: T.text, margin: 0.08, fit: "shrink", valign: "middle" });
      if (hasImage) {
        try { slide.addImage({ data: s.imageData, x: 7.35, y: 1.55, w: 5.25, h: 4.35, sizing: { type: "contain", w: 5.25, h: 4.35 } }); }
        catch (e) { console.warn("PPT image placement skipped", e.message); }
      }
      if (s.activity && String(s.activity).toLowerCase() !== "none") {
        slide.addShape(pptx.ShapeType.roundRect, { x: 0.72, y: 6.25, w: 11.85, h: 0.58, rectRadius: 0.08, line: { color: T.tint, transparency: 100 }, fill: { color: T.tint } });
        slide.addText(`TRY IT: ${s.activity}`, { x: 0.92, y: 6.37, w: 11.4, h: 0.3, fontFace: T.bodyFont, fontSize: 12, bold: true, color: T.accent, margin: 0, fit: "shrink" });
      }
      if (s.notes) slide.addNotes(String(s.notes));
    });

    const name = `${sanitizeName(title)}-${stamp()}.pptx`;
    await pptx.writeFile({ fileName: path.join(DOWNLOADS, name) });
    res.json({ downloadUrl: downloadUrl(name), theme: T.name, pictures, requested: withImages ? slides.length : 0, note: pictureNote });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not create PowerPoint file.");
  }
});

// ----- PDF -----
const PDF_FONT = process.env.PDF_FONT_PATH && fs.existsSync(process.env.PDF_FONT_PATH) ? process.env.PDF_FONT_PATH : null;

function pdfFonts(doc) {
  if (PDF_FONT) { doc.registerFont("Body", PDF_FONT); return { regular: "Body", bold: "Body" }; }
  return { regular: "Helvetica", bold: "Helvetica-Bold" };
}

function drawPdfTable(doc, rows, fonts) {
  const cols = Math.max(...rows.map(r => r.length));
  const usable = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const colW = usable / cols, pad = 5;
  rows.forEach((row, ri) => {
    const head = ri === 0;
    doc.font(head ? fonts.bold : fonts.regular).fontSize(10);
    const cells = Array.from({ length: cols }, (_, c) => row[c] || "");
    const h = Math.max(18, ...cells.map(t => doc.heightOfString(t, { width: colW - pad * 2 }))) + pad * 2;
    if (doc.y + h > doc.page.height - doc.page.margins.bottom) doc.addPage();
    const y = doc.y, x0 = doc.page.margins.left;
    cells.forEach((t, c) => {
      const x = x0 + c * colW;
      doc.rect(x, y, colW, h).fillAndStroke(head ? "#DBEAFE" : "#FFFFFF", "#CBD5E1");
      doc.fillColor(head ? "#1E3A8A" : "#111827").text(t, x + pad, y + pad, { width: colW - pad * 2 });
    });
    doc.y = y + h;
    doc.x = x0;
  });
  doc.moveDown(0.6);
}

function buildPdf(title, content, images) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4", bufferPages: true, info: { Title: title || "Document", Creator: "Richard AI Studio" } });
    const fonts = pdfFonts(doc);
    const chunks = [];
    doc.on("data", c => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.font(fonts.bold).fontSize(20).fillColor("#1E3A8A").text(title || "Document", { align: "center" });
    doc.moveDown(0.4);
    doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).strokeColor("#CBD5E1").stroke();
    doc.moveDown(0.8);

    for (const b of parseBlocks(content)) {
      if (b.type === "heading") {
        doc.moveDown(0.4).font(fonts.bold).fontSize(14).fillColor("#1E3A8A").text(b.text);
        doc.moveDown(0.2);
      } else if (b.type === "bullet") {
        doc.font(fonts.regular).fontSize(11).fillColor("#111827").text(`•  ${b.text}`, { indent: 14, lineGap: 3 });
      } else if (b.type === "numbered") {
        doc.font(fonts.regular).fontSize(11).fillColor("#111827").text(`${b.n}. ${b.text}`, { indent: 14, lineGap: 3 });
      } else if (b.type === "table") {
        drawPdfTable(doc, b.rows, fonts);
      } else if (b.type === "para" && /^VISUAL PROMPT/i.test(b.text)) {
        doc.font(fonts.regular).fontSize(10).fillColor("#475569").text(b.text.replace(/^VISUAL PROMPT:\s*/i, "Picture idea: "), { lineGap: 3 });
      } else {
        doc.font(fonts.regular).fontSize(11).fillColor("#111827").text(b.text, { lineGap: 3 });
      }
    }

    for (const dataUrl of (images || []).filter(Boolean).slice(0, 4)) {
      const match = String(dataUrl).match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/);
      if (!match) continue;
      try {
        doc.addPage();
        doc.font(fonts.bold).fontSize(14).fillColor("#1E3A8A").text("Lesson Visual", { align: "center" });
        doc.moveDown();
        doc.image(Buffer.from(match[2], "base64"), { fit: [480, 620], align: "center", valign: "center" });
      } catch (e) { console.warn("Skipping invalid PDF image", e.message); }
    }

    // Page numbers in the bottom margin.
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const bottom = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc.font(fonts.regular).fontSize(9).fillColor("#64748B")
        .text(`${i + 1} / ${range.count}`, 0, doc.page.height - 30, { align: "center", width: doc.page.width, lineBreak: false });
      doc.page.margins.bottom = bottom;
    }
    doc.end();
  });
}

app.post("/api/generate-pdf", async (req, res) => {
  try {
    const content = requireContent(req, res); if (!content) return;
    const images = Array.isArray(req.body.images) ? req.body.images : [];
    const buffer = await buildPdf(req.body.title, content, images);
    const name = `${sanitizeName(req.body.title)}-${stamp()}.pdf`;
    fs.writeFileSync(path.join(DOWNLOADS, name), buffer);
    res.json({ downloadUrl: downloadUrl(name) });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Could not create PDF.");
  }
});

// ---------- pictures (Gemini) ----------
app.post("/api/generate-flashcard-images", async (req, res) => {
  try {
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 400, "Sign in first.");
    const user = await Store.getCurrentAccount(email);
    if (!user) return fail(res, 401, "Account not found. Please sign in again.");
    if (!canGenerate(user)) return fail(res, 402, "Free plan limit reached. Please upgrade.", { upgrade: true });
    if (!AI.gemini) return fail(res, 503, "Picture generation needs GEMINI_API_KEY.");
    const cards = (Array.isArray(req.body.flashcards) ? req.body.flashcards : []).slice(0, 12);
    if (!cards.length) return fail(res, 400, "No flashcards provided.");
    const images = await mapLimit(cards, 4, async c => AI.generateImage(
      `Create a clear, child-friendly educational illustration for a flashcard. Subject matter: ${c.front}. Meaning/context: ${c.back}. Style: simple, colorful, accurate, uncluttered. No text, watermark, or logos.`
    ));
    if (images.some(Boolean) && user.plan === "free") user.usage++;
    await Store.updateAccount(user);
    res.json({ images: cards.map((c, i) => ({ index: i, front: c.front, imageUrl: images[i] || null })), usage: user.usage, limit: plans[user.plan].monthlyLimit });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Image generation failed.");
  }
});

app.post("/api/generate-lesson-visuals", async (req, res) => {
  try {
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 401, "Please sign in.");
    const user = await Store.getCurrentAccount(email);
    if (!user) return fail(res, 401, "Account not found. Please sign in again.");
    if (!canGenerate(user)) return fail(res, 402, "Free plan limit reached. Please upgrade.", { upgrade: true });
    if (!AI.gemini) return fail(res, 503, "Real lesson illustrations need GEMINI_API_KEY on the server.");
    const prompts = (Array.isArray(req.body.prompts) ? req.body.prompts : [])
      .slice(0, 4).map(p => String(p).trim().slice(0, 900)).filter(p => p.length > 12);
    if (!prompts.length) return fail(res, 400, "No usable visual prompts found in this lesson plan.");
    const generated = await mapLimit(prompts, 2, async prompt => {
      try { return await AI.generateImage(pictureRequest(prompt)); }
      catch (error) {
        console.error("Lesson illustration generation failed:", error);
        return null;
      }
    });
    const images = prompts.map((prompt, index) => ({
      prompt,
      imageUrl: generated[index] || null,
      kind: "illustration"
    }));
    const pictures = images.filter(item => item.imageUrl).length;
    if (!pictures) return fail(res, 502, "No real illustrations were generated. Check the Gemini image model, API quota and billing, then try again.");
    if (user.plan === "free") user.usage++;
    await Store.updateAccount(user);
    res.json({
      images,
      pictures,
      note: pictures < prompts.length ? `${pictures} of ${prompts.length} illustrations were generated. Missing images are shown as unavailable, not replaced with placeholders.` : "",
      usage: user.usage,
      limit: plans[user.plan].monthlyLimit
    });
  } catch (e) {
    console.error("Lesson visual generation request failed:", e);
    fail(res, 500, pictureErrorMessage(e));
  }
});

// ---------- AI video (Gemini Veo) ----------
// Veo takes minutes, so the browser starts a job and polls instead of holding one request open.
const videoJobs = new Map();

// Turns a Veo or network error into a plain message a teacher can act on. Raw details go to the server log only.
function videoErrorMessage(e) {
  const raw = String(e?.message || e || "");
  if (/API_KEY_INVALID|API key not valid|\b401\b/i.test(raw)) return "The Gemini API key is not valid. Check GEMINI_API_KEY in the server settings.";
  if (/RESOURCE_EXHAUSTED|quota|\b429\b/i.test(raw)) return "The video service is busy or the Gemini quota is used up. Try again in a little while.";
  if (/PERMISSION_DENIED|billing|not enabled|not supported|\b403\b|\b404\b|NOT_FOUND/i.test(raw)) return "Video generation is not enabled for this Gemini key. Veo needs a Gemini API key with billing and access to the video model (VEO_MODEL).";
  if (/fetch failed|ECONNRESET|ETIMEDOUT|network/i.test(raw)) return "The video service could not be reached. Try again.";
  return "Video generation could not start. The server log has the details.";
}

app.post("/api/generate-video", async (req, res) => {
  try {
    const email = emailOf(req);
    if (!validEmail(email)) return fail(res, 400, "Sign in first.");
    const user = await Store.getCurrentAccount(email);
    if (!user) return fail(res, 401, "Account not found. Please sign in again.");
    if (user.videoUsage >= plans[user.plan].videoLimit) {
      return fail(res, 402, `You have used your ${plans[user.plan].videoLimit} free videos this month. Upgrade to Premium for unlimited videos.`, { upgrade: true });
    }
    if (!AI.gemini) return fail(res, 503, "Video generation needs GEMINI_API_KEY on the server.");
    const prompt = String(req.body.prompt || "").trim();
    if (prompt.length < 10) return fail(res, 400, "Enter a detailed video prompt.");
    let op;
    try {
      op = await AI.gemini.models.generateVideos({ model: AI.MODELS.video, prompt: prompt.slice(0, 2000) });
    } catch (e) {
      console.error("Veo start failed:", e);
      return fail(res, 502, videoErrorMessage(e));
    }
    user.videoUsage = (user.videoUsage || 0) + 1;
    await Store.updateAccount(user);
    const id = crypto.randomBytes(12).toString("hex");
    videoJobs.set(id, { email, op, videoUrl: null, error: null, misses: 0, created: Date.now() });
    res.json({ jobId: id, message: "Video generation started. This can take a few minutes." });
  } catch (e) {
    console.error(e);
    fail(res, 500, "Video generation could not start.");
  }
});

app.get("/api/video-status/:id", async (req, res) => {
  const job = videoJobs.get(req.params.id);
  if (!job || job.email !== emailOf(req)) return fail(res, 404, "Video job not found. Start the video again.");
  if (job.videoUrl) return res.json({ done: true, videoUrl: job.videoUrl });
  if (job.error) return fail(res, 500, job.error);
  try {
    job.op = await AI.gemini.operations.getVideosOperation({ operation: job.op });
    job.misses = 0;
  } catch (e) {
    // A single failed check is usually a network blip, so keep polling. Give up after several in a row.
    console.error("Veo status check failed:", e);
    job.misses++;
    if (job.misses >= 5) { job.error = videoErrorMessage(e); return fail(res, 502, job.error); }
    return res.json({ done: false });
  }
  if (!job.op.done) return res.json({ done: false });

  if (job.op.error) {
    console.error("Veo operation error:", job.op.error);
    job.error = "Video generation stopped before it finished. Try a shorter or simpler description.";
    return fail(res, 500, job.error);
  }
  const resp = job.op.response || {};
  const video = resp.generatedVideos?.[0];
  if (!video) {
    job.error = resp.raiMediaFilteredReasons?.length || resp.raiMediaFilteredCount
      ? "The video was blocked by the safety filter. Describe a classroom-friendly scene without real people, violence or brand names."
      : "Video generation finished without a video. Try a different description.";
    return fail(res, 500, job.error);
  }
  try {
    const name = `video-${stamp()}.mp4`;
    let bytes;
    if (video.video?.videoBytes) {
      bytes = Buffer.from(video.video.videoBytes, "base64");
    } else if (video.video?.uri) {
      const file = await fetch(video.video.uri, { headers: { "x-goog-api-key": process.env.GEMINI_API_KEY || "" } });
      if (!file.ok) throw new Error(`Video download failed with status ${file.status}`);
      bytes = Buffer.from(await file.arrayBuffer());
    } else {
      job.error = "The finished video had no file to download. Try again.";
      return fail(res, 500, job.error);
    }
    fs.writeFileSync(path.join(DOWNLOADS, name), bytes);
    job.videoUrl = downloadUrl(name);
    res.json({ done: true, videoUrl: job.videoUrl });
  } catch (e) {
    console.error("Video download failed:", e);
    job.error = "The video was made but could not be saved. Try again.";
    fail(res, 500, job.error);
  }
});

// Drop finished or stale video jobs.
setInterval(() => {
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, job] of videoJobs) if (job.created < cutoff) videoJobs.delete(id);
}, 10 * 60 * 1000).unref();

// ---------- startup ----------
// Generated files are private to signed-in users; do not expose the downloads folder publicly.
app.use("/downloads", async (req, res, next) => {
  try {
    const email = await authenticatedEmail(req);
    if (!email) return res.status(401).json({ error: "Please sign in to access this file." });
    next();
  } catch (error) {
    console.error("Download authorization failed:", error.message);
    res.status(503).json({ error: "File access is temporarily unavailable." });
  }
});
app.use("/downloads", express.static(DOWNLOADS, { maxAge: "1h" }));
app.use((req, res) => {
  // Browsers get a readable page with links; API calls keep getting JSON.
  if (req.path.startsWith("/api/") || req.accepts(["html", "json"]) === "json") return res.status(404).json({ error: "Not found." });
  res.status(404).type("html").send(`<!DOCTYPE html><meta charset="utf-8"><title>Page not found · Richard AI Studio</title>
<body style="font-family:system-ui,sans-serif;max-width:560px;margin:60px auto;padding:0 20px;color:#0f172a">
<h1>Page not found</h1><p>The address <code>${req.path.replace(/[<>&"]/g, "")}</code> does not exist.</p>
<p><a href="/">Studio home</a> · <a href="/chat.html">AI chat</a></p></body>`);
});

await Store.initStore();

const PORT = process.env.PORT || 10000;
const server = app.listen(PORT, "0.0.0.0", () => {
  const status = AI.providerStatus();
  console.log(`Richard AI Studio running on port ${PORT}. Default AI provider: ${status.default || "none configured"}`);
});

