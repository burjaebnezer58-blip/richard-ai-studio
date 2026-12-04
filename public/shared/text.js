
// Dependency-free text helpers shared by the browser and the server.
// Used for on-screen rendering, Word/PDF layout, and Excel row parsing.

export function cleanGeneratedText(value) {
  return String(value || "")
    .replace(/```[a-zA-Z]*\n?/g, "")
    .replace(/```/g, "")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/(?<!\*)\*(?!\*)([^*]+)\*(?!\*)/g, "$1")
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const LABEL_LINE = /^[^:]{1,40}:\s+\S/;          // "Objective: learn verbs"
const END_PUNCT = /[.!?,;]$/;

function isHeadingCandidate(line) {
  if (line.length > 90) return false;
  if (line.split(/\s+/).length > 10) return false;
  if (END_PUNCT.test(line)) return false;
  if (/^VISUAL PROMPT/i.test(line)) return false;
  if (LABEL_LINE.test(line)) return false;     // labelled content is not a heading
  return true;
}

function splitTableRow(line) {
  return line.replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
}

// Turns plain/markdown-ish generator output into structured blocks.
// Types: heading | para | bullet | numbered | table
export function parseBlocks(input) {
  const lines = String(input || "").replace(/\r\n?/g, "\n").split("\n");
  const blocks = [];
  let prevBlank = true;
  const nextNonBlank = idx => {
    for (let j = idx + 1; j < lines.length; j++) if (lines[j].trim()) return lines[j].trim();
    return "";
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { prevBlank = true; i++; continue; }

    if ((line.match(/\|/g) || []).length >= 2) {
      const rows = [];
      while (i < lines.length && (lines[i].match(/\|/g) || []).length >= 1) {
        const t = lines[i].trim();
        if (!/^[\s|:\-]+$/.test(t)) rows.push(splitTableRow(t));
        i++;
      }
      if (rows.length) blocks.push({ type: "table", rows });
      prevBlank = false;
      continue;
    }

    const bullet = line.match(/^(?:[-*•]|–)\s+(.+)$/);
    const numbered = line.match(/^(\d{1,3})[.)]\s+(.+)$/);
    const next = nextNonBlank(i);
    const nextIsListItem = /^(?:[-*•]|\d{1,3}[.)])\s+/.test(next);

    if (bullet) {
      blocks.push({ type: "bullet", text: bullet[1] });
    } else if (numbered && prevBlank && isHeadingCandidate(line) && !nextIsListItem) {
      blocks.push({ type: "heading", text: line.replace(/^\d{1,3}[.)]\s+/, "").replace(/:$/, "") });
    } else if (numbered) {
      blocks.push({ type: "numbered", n: numbered[1], text: numbered[2] });
    } else if (prevBlank && isHeadingCandidate(line)) {
      blocks.push({ type: "heading", text: line.replace(/:$/, "") });
    } else {
      blocks.push({ type: "para", text: line });
    }
    prevBlank = false;
    i++;
  }
  return blocks;
}

function splitRow(line, { forceComma = false, columns = 0 } = {}) {
  let text = line.replace(/^(?:[-*•]|\d+[.)])\s+/, "");
  let cells;
  if (text.includes("|")) cells = text.replace(/^\|/, "").replace(/\|$/, "").split("|");
  else if (text.includes("\t")) cells = text.split("\t");
  else if (forceComma && text.includes(",")) cells = text.split(",");
  else if (columns > 1 && text.includes(",")) {
    const parts = text.split(",");
    cells = parts.length > columns ? [...parts.slice(0, columns - 1), parts.slice(columns - 1).join(",")] : parts;
  } else cells = [text];
  return cells.map(c => c.trim());
}

// Parses "SHEET n: Name" workbook output into sheets of rows.
// Lines beginning "Column headers:" become a header row. Anything else is a row.
// Content without any SHEET marker becomes one sheet named "Content".
export function parseSheets(input) {
  const lines = String(input || "").replace(/\r\n?/g, "\n").split("\n")
    .map(l => l.trim().replace(/\*\*/g, "").replace(/^#+\s*/, "")).filter(Boolean);
  const sheets = [];
  let cur = null;
  const start = name => { cur = { name, rows: [] }; sheets.push(cur); return cur; };
  for (const line of lines) {
    const sheetMatch = line.match(/^SHEET\s*\d*\s*[:\-–]?\s*(.*)$/i);
    if (sheetMatch) { start(sheetMatch[1].trim() || `Sheet ${sheets.length + 1}`); continue; }
    if (/^(Provide\s+\d+|Return:?$)/i.test(line)) continue;
    if (/^[-|:\s]+$/.test(line)) continue;
    if (!cur) start("Content");
    const headerMatch = line.match(/^Column headers?\s*:\s*(.+)$/i);
    if (headerMatch) { cur.rows.push(splitRow(headerMatch[1], { forceComma: true })); continue; }
    const headerCols = (cur.rows[0] && cur.rows[0].length) || 0;
    cur.rows.push(splitRow(line, { columns: headerCols }));
  }
  return sheets
    .map(s => ({ name: s.name, rows: s.rows.filter(r => r.some(c => c)) }))
    .filter(s => s.rows.length);
}

export function sanitizeSheetName(name, used) {
  const base = (name || "Sheet").replace(/[\\\/?*\[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 28) || "Sheet";
  let candidate = base, k = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${base.slice(0, 26)} ${k++}`;
  used.add(candidate.toLowerCase());
  return candidate;
}
