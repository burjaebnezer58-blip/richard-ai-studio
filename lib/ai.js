// One interface for Gemini and Claude. The rest of the app never talks to a vendor SDK directly.
import { GoogleGenAI } from "@google/genai";
import Anthropic from "@anthropic-ai/sdk";

const gemini = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;
const claude = process.env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }) : null;

export const MODELS = {
  gemini: (process.env.GEMINI_MODEL && process.env.GEMINI_MODEL !== "gemini-2.5-flash") ? process.env.GEMINI_MODEL : "gemini-3.5-flash-lite",
  claude: process.env.CLAUDE_MODEL || process.env.STUDIO_MODEL || "claude-sonnet-5-5",
  image: process.env.IMAGE_MODEL || "gemini-2.5-flash-image",
  video: process.env.VEO_MODEL || "veo-3.1-generate-preview",
  live: process.env.LIVE_MODEL || "gemini-2.5-flash-native-audio-preview-09-2025"
};

export const LABELS = { gemini: "Gemini", claude: "Claude" };

export function isAvailable(provider) {
  return provider === "gemini" ? Boolean(gemini) : provider === "claude" ? Boolean(claude) : false;
}

export function defaultProvider() {
  const preferred = process.env.DEFAULT_PROVIDER;
  if (preferred && isAvailable(preferred)) return preferred;
  return isAvailable("gemini") ? "gemini" : isAvailable("claude") ? "claude" : null;
}

// Use the requested provider when it is configured, otherwise fall back to the default.
export function resolveProvider(requested) {
  return isAvailable(requested) ? requested : defaultProvider();
}

export function providerStatus() {
  return {
    default: defaultProvider(),
    providers: ["gemini", "claude"].map(id => ({
      id, label: LABELS[id], available: isAvailable(id), model: MODELS[id]
    })),
    imagesAvailable: Boolean(gemini),
    videoAvailable: Boolean(gemini),
    liveAvailable: Boolean(gemini)
  };
}

const TEXT_MIME = /^(text\/|application\/json$)/;
const CLAUDE_IMAGE = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

// messages: [{ role: "user" | "assistant", text: string, files?: [{ name, mime, data(base64) }] }]
export async function generateText({ provider, system, messages, maxTokens = 4096 }) {
  if (provider === "claude") return claudeText({ system, messages, maxTokens });
  return geminiText({ system, messages, maxTokens });
}

function fileToText(file) {
  return `\n\n[File: ${file.name}]\n${Buffer.from(file.data, "base64").toString("utf8").slice(0, 60000)}`;
}

async function geminiText({ system, messages, maxTokens }) {
  if (!gemini) throw new Error("Gemini is not configured. Add GEMINI_API_KEY.");
  const contents = messages.map(m => {
    const parts = [];
    for (const f of m.files || []) {
      if (TEXT_MIME.test(f.mime)) parts.push({ text: fileToText(f) });
      else parts.push({ inlineData: { mimeType: f.mime, data: f.data } });
    }
    parts.push({ text: m.text || " " });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await gemini.models.generateContent({
        model: MODELS.gemini,
        contents,
        config: { systemInstruction: system, maxOutputTokens: maxTokens }
      });
      return r.text ?? "";
    } catch (error) {
      lastError = error;
      const status = Number(error?.status || error?.code || error?.error?.code || 0);
      const message = String(error?.message || "");
      const transient = status === 429 || status === 503 || /UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|temporarily unavailable/i.test(message);
      if (!transient || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 1200 * (attempt + 1)));
    }
  }
  throw lastError;
}

function toClaudeMessages(messages) {
  const out = [];
  for (const m of messages) {
    const role = m.role === "assistant" ? "assistant" : "user";
    const blocks = [];
    for (const f of m.files || []) {
      if (TEXT_MIME.test(f.mime)) blocks.push({ type: "text", text: fileToText(f).trim() });
      else if (CLAUDE_IMAGE.has(f.mime)) blocks.push({ type: "image", source: { type: "base64", media_type: f.mime, data: f.data } });
      else if (f.mime === "application/pdf") blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: f.data } });
    }
    blocks.push({ type: "text", text: m.text || "Please review the attached file(s)." });
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: blocks });
  }
  while (out.length && out[0].role !== "user") out.shift();   // Claude requires the first turn from the user
  return out;
}

async function claudeText({ system, messages, maxTokens }) {
  if (!claude) throw new Error("Claude is not configured. Add ANTHROPIC_API_KEY.");
  const r = await claude.messages.create({
    model: MODELS.claude,
    max_tokens: maxTokens,
    system,
    messages: toClaudeMessages(messages)
  });
  return (r.content || []).filter(b => b.type === "text").map(b => b.text).join("");
}

// Classroom picture for slides and lesson plans. Returns a data URL or null. Gemini only.
export async function generateImage(prompt) {
  if (!gemini) return null;
  // API errors (quota, billing, unsupported model) throw so the server can log the real reason.
  const r = await gemini.models.generateContent({
    model: MODELS.image,
    contents: prompt,
    config: { responseModalities: ["TEXT", "IMAGE"] }
  });
  const part = (r.candidates?.[0]?.content?.parts || []).find(p => p.inlineData?.data);
  if (!part) {
    console.warn("Image model returned no picture. Finish reason:", r.candidates?.[0]?.finishReason || "unknown");
    return null;
  }
  return `data:${part.inlineData.mimeType || "image/png"};base64,${part.inlineData.data}`;
}

export { gemini };

