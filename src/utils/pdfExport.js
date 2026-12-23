// MicroID Lab Guide — Direct PDF export (data sheet + risk assessment memo)
// jsPDF is loaded on demand so it never slows down the app's first load.

import { deliverFile, localDateStamp } from "./deliverFile";
import { COURSE_TITLE, DEPARTMENT, formatResult, pairNames, poolEvidence, shortDate, memoName } from "./report";

export { formatResult };

const PAGE = { w: 612, h: 792, margin: 48 }; // US Letter, points

// jsPDF's built-in fonts only cover Latin-1. Map the symbols the app uses to
// plain equivalents and drop anything else that can't be drawn.
export function pdfSafe(value) {
  return String(value ?? "")
    .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/[⁰¹²³⁴-⁹]/g, (c) => ({ "⁰": "0", "¹": "1", "²": "2", "³": "3" }[c] ?? String(c.charCodeAt(0) - 0x2070)))
    .replace(/[−–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/←/g, "<-")
    .replace(/≥/g, ">=")
    .replace(/≤/g, "<=")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, "...")
    .replace(/[•·]/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/\t/g, "  ")
    .replace(/[αβγδΔλΩ]/g, (c) => ({ "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "Δ": "delta", "λ": "lambda", "Ω": "ohm" }[c]))
    .replace(/μ/g, "µ")
    .replace(/[✓✔]/g, "yes")
    .replace(/[✗✘]/g, "no")
    .replace(/×/g, "x")
    // fold accented letters Latin-1 can't hold (ń → n); Latin-1 ones (é) are kept
    .replace(/[\u0100-\u024f]/g, (c) => c.normalize("NFKD").replace(/[\u0300-\u036f]/g, ""))
    .replace(/[^\n\r\x20-\x7e\xa1-\xff]/g, "");
}

const slug = (s) => (String(s || "unknown").replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "") || "unknown");

/** "3" → "Unknown #3"; "#3" → "Unknown #3"; "PRACTICE" → "Unknown PRACTICE". */
export function unknownLabel(cultureNumber) {
  const n = String(cultureNumber ?? "").trim();
  if (!n) return "Unknown ___";
  if (/unknown/i.test(n)) return n;
  return /^\d+$/.test(n) ? `Unknown #${n}` : `Unknown ${n}`;
}

// Small layout helper around a jsPDF document: tracks the cursor and adds
// pages as needed.
function createWriter(doc, font, margin = PAGE.margin) {
  const contentW = PAGE.w - margin * 2;
  const bottom = PAGE.h - margin;
  let y = margin;
  const ensure = (needed) => {
    if (y + needed > bottom) {
      doc.addPage();
      y = margin;
    }
  };
  const w = {
    get y() { return y; },
    set y(v) { y = v; },
    margin,
    contentW,
    ensure,
    space: (pts) => { y += pts; },
    text(str, { size = 10, style = "normal", color = [30, 41, 59], indent = 0, align = "left", lineGap = 1.35, width } = {}) {
      doc.setFont(font, style);
      doc.setFontSize(size);
      doc.setTextColor(...color);
      const maxW = width ?? contentW - indent;
      const lines = doc.splitTextToSize(pdfSafe(str), maxW);
      const lh = size * lineGap;
      for (const line of lines) {
        ensure(lh);
        const x = align === "center" ? PAGE.w / 2 : align === "right" ? PAGE.w - margin : margin + indent;
        doc.text(line, x, y + size * 0.85, { align });
        y += lh;
      }
    },
    // `keepWith` reserves room for what follows, so a heading is never left
    // alone at the foot of a page.
    heading(str, keepWith = 0) {
      y += 10;
      ensure(30 + keepWith);
      w.text(str, { size: 12, style: "bold", color: [0, 48, 135] });
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.6);
      doc.line(margin, y + 1, PAGE.w - margin, y + 1);
      y += 7;
    },
    // Two-column label / value row with wrapping in the value column.
    row(label, value) {
      if (value === undefined || value === null || String(value).trim() === "") return;
      const labelW = 170;
      const size = 9.5;
      const lh = size * 1.35;
      doc.setFont(font, "normal");
      doc.setFontSize(size);
      const labelLines = doc.splitTextToSize(pdfSafe(label), labelW - 8);
      doc.setFont(font, "bold"); // measure the value in the weight it is drawn with
      const valueLines = doc.splitTextToSize(pdfSafe(value), contentW - labelW);
      const rows = Math.max(labelLines.length, valueLines.length);
      for (let i = 0; i < rows; i++) {
        ensure(lh);
        if (labelLines[i]) {
          doc.setFont(font, "normal");
          doc.setTextColor(100, 116, 139);
          doc.text(labelLines[i], margin, y + size * 0.85);
        }
        if (valueLines[i]) {
          doc.setFont(font, "bold");
          doc.setTextColor(30, 41, 59);
          doc.text(valueLines[i], margin + labelW, y + size * 0.85);
        }
        y += lh;
      }
      y += 2;
    },
    // A ruled table. columns: [{ header, width }] (widths sum to the content
    // width); rows: arrays of cell text. A row is never split across pages.
    table(columns, rows, { size = 8.5 } = {}) {
      const pad = 3;
      const lh = size * 1.3;
      const xs = [];
      let x = margin;
      for (const col of columns) {
        xs.push(x);
        x += col.width;
      }
      const wrap = (cells, header) => {
        doc.setFont(font, header ? "bold" : "normal");
        doc.setFontSize(size);
        return cells.map((cell, i) => doc.splitTextToSize(pdfSafe(cell ?? ""), columns[i].width - pad * 2));
      };
      const heightOf = (wrapped) => Math.max(1, ...wrapped.map((lines) => lines.length)) * lh + pad * 2;
      const drawRow = (cells, header = false, keepWith = 0) => {
        const wrapped = wrap(cells, header);
        const h = heightOf(wrapped);
        ensure(h + keepWith);
        doc.setFont(font, header ? "bold" : "normal");
        doc.setFontSize(size);
        if (header) {
          doc.setFillColor(241, 245, 249);
          doc.rect(margin, y, contentW, h, "F");
        }
        doc.setTextColor(...(header ? [71, 85, 105] : [30, 41, 59]));
        wrapped.forEach((lines, i) =>
          lines.forEach((line, j) => doc.text(line, xs[i] + pad, y + pad + size * 0.85 + j * lh))
        );
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.5);
        doc.line(margin, y + h, margin + contentW, y + h);
        y += h;
      };
      // Keep the column headings on the same page as the first row
      drawRow(columns.map((c) => c.header), true, rows.length ? heightOf(wrap(rows[0], false)) : 0);
      rows.forEach((cells) => drawRow(cells));
      y += 4;
    },
    // A paragraph that starts with a bold run-in heading on the same line,
    // as in a military memorandum: "1. BOTTOM LINE.  The organism is ...".
    runIn(heading, str, { size = 11, lineGap = 1.25, color = [0, 0, 0], muted = false } = {}) {
      const lh = size * lineGap;
      const baseline = () => y + size * 0.85;
      const paragraphs = pdfSafe(str).split(/\n+/).map((p) => p.trim()).filter(Boolean);
      const bodyStyle = muted ? "italic" : "normal";
      const bodyColor = muted ? [110, 110, 110] : color;
      doc.setFontSize(size);
      doc.setFont(font, "bold");
      const head = `${pdfSafe(heading)}  `;
      const headW = doc.getTextWidth(head);
      doc.setFont(font, bodyStyle);
      // Fit as many words as will go beside the heading
      const words = (paragraphs[0] || "").split(/\s+/).filter(Boolean);
      let first = "";
      let used = 0;
      while (used < words.length) {
        const next = first ? `${first} ${words[used]}` : words[used];
        if (doc.getTextWidth(next) > contentW - headW) break;
        first = next;
        used++;
      }
      ensure(lh * (paragraphs.length && used < words.length ? 2 : 1)); // keep the heading with its text
      doc.setFont(font, "bold");
      doc.setTextColor(...color);
      doc.text(head, margin, baseline());
      doc.setFont(font, bodyStyle);
      doc.setTextColor(...bodyColor);
      if (first) doc.text(first, margin + headW, baseline());
      y += lh;
      const rest = [words.slice(used).join(" "), ...paragraphs.slice(1)].filter(Boolean);
      for (const paragraph of rest) {
        for (const line of doc.splitTextToSize(paragraph, contentW)) {
          ensure(lh);
          doc.text(line, margin, baseline());
          y += lh;
        }
      }
    },
  };
  return w;
}

function addPageNumbers(doc, font, footer, { always = true } = {}) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont(font, "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(pdfSafe(footer), PAGE.margin, PAGE.h - 24);
    if (always || n > 1) doc.text(`Page ${i} of ${n}`, PAGE.w - PAGE.margin, PAGE.h - 24, { align: "right" });
  }
}

async function newDoc() {
  const { jsPDF } = await import("jspdf");
  return new jsPDF({ unit: "pt", format: "letter" });
}

// ─── Data sheet ──────────────────────────────────────────────────
export async function buildDataSheetPdf(data) {
  const { cadet, incident, gram, morphology, finalId, org, customOrgName, testPhotos, report } = data;
  const doc = await newDoc();
  const font = "helvetica";
  const w = createWriter(doc, font);
  const { names, joined } = pairNames(cadet.name, cadet.partner);

  w.text("Bio 431: Unknown Bacterial Identification - Data Sheet", { size: 15, style: "bold", color: [0, 48, 135] });
  doc.setDrawColor(0, 48, 135);
  doc.setLineWidth(1.5);
  doc.line(PAGE.margin, w.y + 2, PAGE.w - PAGE.margin, w.y + 2);
  w.space(8);
  w.text(`${DEPARTMENT} - ${COURSE_TITLE}`, { size: 9, color: [100, 116, 139] });
  w.space(8);

  w.row(names.length > 1 ? "Cadets" : "Cadet", joined || "-");
  w.row("Lab Section", cadet.section || "-");
  w.row("Culture Number", cadet.cultureNumber || "-");
  w.row("Date", new Date().toLocaleDateString());

  if (incident?.scenario) {
    w.heading("Incident Report");
    w.text(incident.scenario, { size: 9.5 });
    w.space(3);
    w.row("Sample Source", incident.sampleSource);
    w.row("Location", incident.location);
    w.row("Sample ID", incident.sampleId);
    w.row("Date Reported", incident.dateReported);
    w.row("Notes", incident.notes);
  }

  if (org || customOrgName) {
    w.heading("Final Identification");
    w.text(org ? org.name : customOrgName, { size: 13, style: "bolditalic", color: [0, 48, 135] });
    w.space(2);
    w.row("Biosafety Level", org ? `BSL-${org.bslLevel}` : customOrgName ? "Write-in ID (not in database)" : "");
    w.row("How sure", finalId?.confidence ? `${finalId.confidence} confidence` : "");
    w.row("Status", finalId?.confirmed ? "Confirmed by the pair" : "Proposed (not yet confirmed)");
    w.row("Evidence and reasoning", finalId?.notes);
  }

  w.heading("Morphological Characteristics");
  w.row("Gram Reaction", gram?.reaction);
  w.row("Cell Shape", gram?.shape);
  w.row("Arrangement", gram?.arrangement);
  w.row("Endospore", morphology?.endospore);
  w.row("Acid-Fast", morphology?.acidFast);
  w.row("Capsule", morphology?.capsule);
  w.row("Gram Stain Notes", gram?.notes);

  const colony = morphology?.colony || {};
  const colonyRows = [
    ["Colony Size", colony.size], ["Colony Shape", colony.shape], ["Margin", colony.margin],
    ["Elevation", colony.elevation], ["Surface Texture", colony.surfaceTexture], ["Pigment", colony.pigment],
    ["Opacity", colony.opacity], ["Growth Medium", colony.growthMedium],
    ["Growth Temperature", colony.growthTemp], ["Colony Notes", colony.notes],
  ].filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== "");
  if (colonyRows.length) {
    w.heading("Colony Description");
    colonyRows.forEach(([l, v]) => w.row(l, v));
  }

  // Test plan and results: one row per test planned or run, oldest first
  w.heading("Test Plan and Results", 70);
  const rows = report?.rows || [];
  if (rows.length === 0) {
    w.text("No tests planned or recorded.", { size: 9.5, color: [100, 116, 139] });
  } else {
    w.table(
      [
        { header: "#", width: 20 },
        { header: "Test", width: 110 },
        { header: "Why this test", width: 152 },
        { header: "Result", width: 134 },
        { header: "Ruled out", width: 100 },
      ],
      rows.map((r, i) => {
        const reason = r.reason
          ? `${r.reason}${r.plannedAt ? ` [written ${shortDate(r.plannedAt)}${r.reasonAfterResult ? ", after the result" : ""}${r.revisedAt ? `; revised ${shortDate(r.revisedAt)}` : ""}]` : ""}`
          : "(no reason recorded)";
        const earlier = r.history.map((h) => `Earlier read: ${h.result}${h.recordedAt ? ` [${shortDate(h.recordedAt)}]` : ""}${h.notes ? ` (${h.notes})` : ""}`);
        const result =
          r.status === "planned"
            ? "Planned, not yet read"
            : [
                `${r.result}${r.recordedAt ? ` [${shortDate(r.recordedAt)}]` : ""}${r.status === "unclear" ? " - repeat needed" : ""}`,
                r.notes && `Notes: ${r.notes}`,
                ...earlier,
              ].filter(Boolean).join("\n");
        return [String(i + 1), r.name, reason, result, r.ruledOut.length ? r.ruledOut.join("; ") : "-"];
      })
    );
  }

  // Where each organism in the course's unknown pool stands
  if (report?.pool?.length) {
    w.heading("Unknown Pool: Evidence For and Against Each Organism", 50);
    w.table(
      [
        { header: "Organism", width: 150 },
        { header: "Status", width: 66 },
        { header: "Evidence", width: 300 },
      ],
      report.pool.map((p) => [p.name, p.status === "fits" ? "Still fits" : "Ruled out", poolEvidence(p)])
    );
    if (report.otherFits.length) {
      w.text(`Organisms outside the pool that also fit these results: ${report.otherFits.join("; ")}.`, { size: 8.5, color: [100, 116, 139] });
    }
  }

  const photos = Object.values(testPhotos || {}).filter((p) => typeof p?.dataUrl === "string" && p.dataUrl.startsWith("data:image/"));
  if (photos.length) {
    w.heading("Lab Photo Documentation");
    const cols = 2;
    const gap = 14;
    const cellW = (w.contentW - gap * (cols - 1)) / cols;
    const imgH = 150;
    const cellH = imgH + 46;
    photos.forEach((photo, i) => {
      const col = i % cols;
      if (col === 0) w.ensure(cellH);
      const x = PAGE.margin + col * (cellW + gap);
      const top = w.y;
      try {
        const props = doc.getImageProperties(photo.dataUrl);
        const scale = Math.min(cellW / props.width, imgH / props.height);
        const dw = props.width * scale;
        const dh = props.height * scale;
        doc.addImage(photo.dataUrl, props.fileType || "JPEG", x + (cellW - dw) / 2, top + (imgH - dh) / 2, dw, dh);
      } catch {
        doc.setFont(font, "italic");
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text("(photo could not be embedded)", x, top + 12);
      }
      doc.setFont(font, "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(doc.splitTextToSize(pdfSafe(photo.testName || "Photo"), cellW)[0] || "", x, top + imgH + 12);
      doc.setFont(font, "normal");
      doc.setTextColor(100, 116, 139);
      const sub = [photo.recordedResult ? `Result: ${photo.recordedResult}` : "", photo.caption || ""].filter(Boolean).join(" - ");
      if (sub) doc.text(doc.splitTextToSize(pdfSafe(sub), cellW).slice(0, 2), x, top + imgH + 23);
      if (col === cols - 1 || i === photos.length - 1) w.y = top + cellH;
    });
  }

  addPageNumbers(doc, font, `Generated by MicroID Lab Guide - Bio 431 USAFA - ${new Date().toLocaleString()}`);
  return { doc, filename: `MicroID_DataSheet_${slug(cadet.name)}_${localDateStamp()}.pdf` };
}

// ─── Commander's Risk Assessment Memo ────────────────────────────
// The five parts the project guide asks for, in its order. The bottom line
// comes first; the incident as reported is printed last, for reference.
export const MEMO_SECTIONS = [
  { key: "bottomLine", heading: "1. BOTTOM LINE." },
  { key: "evidence", heading: "2. EVIDENCE." },
  { key: "risk", heading: "3. RISK." },
  { key: "recommendation", heading: "4. RECOMMENDATION." },
  { key: "limits", heading: "5. LIMITS." },
];

const MEMO_SIZES = [12, 11.5, 11, 10.5, 10]; // tried largest first until the memo fits one page

function renderMemo(doc, data, size) {
  const { cadet, incident, org, customOrgName, finalId, onRecord, memo = {} } = data;
  const font = "times";
  const w = createWriter(doc, font, 54);
  const lineGap = size >= 11 ? 1.25 : 1.2;
  const black = [0, 0, 0];
  const body = (str, opts = {}) => w.text(str, { size, color: black, lineGap, ...opts });
  // "Doe, Jane A" is how the form asks for names; a memo reads "Jane A Doe"
  const names = pairNames(cadet.name, cadet.partner).names.map(memoName);
  const joined = names.join(" and ");
  const section = cadet.section ? `Bio 431 Section ${cadet.section}` : "Bio 431";

  body("DEPARTMENT OF THE AIR FORCE", { style: "bold", align: "center", size: size + 1 });
  body(`${DEPARTMENT} - ${COURSE_TITLE}`, { align: "center" });
  w.space(size * 0.9);
  body(new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }), { align: "right" });
  w.space(size * 0.4);

  w.runIn("MEMORANDUM FOR", (memo.recipient || "").trim().toUpperCase() || "[the commander named in your scenario]", { size, lineGap, muted: !memo.recipient?.trim() });
  w.runIn("FROM:", `${joined || "[Cadet names]"}, ${section}`, { size, lineGap });
  w.runIn("SUBJECT:", `Identification and Risk Assessment, ${unknownLabel(cadet.cultureNumber)}`, { size, lineGap });
  w.space(size * 0.7);

  for (const { key, heading } of MEMO_SECTIONS) {
    const written = (memo[key] || "").trim();
    w.runIn(heading, written || "[Not yet written]", { size, lineGap, muted: !written });
    if (key === "evidence") {
      // The app fills in what is on record; the cadets explain it above.
      const name = org ? org.name : customOrgName;
      const record = [
        name ? `identified as ${name}${finalId?.confidence ? ` (${finalId.confidence} confidence)` : ""}` : "no identification entered yet",
        onRecord,
      ].filter(Boolean).join(". Results: ");
      w.text(`On record in MicroID: ${record}.`, { size: size - 1.5, color: [70, 70, 70], lineGap: 1.2 });
    }
    w.space(size * 0.55);
  }

  w.runIn("AI use:", (memo.aiUse || "").trim() || "[No statement entered]", { size: size - 1, lineGap: 1.2, muted: !memo.aiUse?.trim() });

  // Signature block, kept together
  const sigLines = names.length ? names : ["[Cadet name]"];
  w.ensure(size * 5);
  w.space(size * 2.2);
  const colW = w.contentW / 2;
  doc.setFont(font, "normal");
  doc.setFontSize(size);
  doc.setTextColor(...black);
  sigLines.slice(0, 2).forEach((name, i) => {
    const x = w.margin + i * colW;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.6);
    doc.line(x, w.y, x + colW - 36, w.y);
    doc.text(pdfSafe(name), x, w.y + size);
    doc.text(pdfSafe(section), x, w.y + size * 2.15);
  });
  w.space(size * 2.6);
  body("Attachment: Identification Data Sheet", { size: size - 1 });

  // The incident as the cadets were given it, for the reader's reference
  w.space(size * 0.6);
  w.ensure(40);
  doc.setDrawColor(150, 150, 150);
  doc.setLineWidth(0.5);
  doc.line(w.margin, w.y, PAGE.w - w.margin, w.y);
  w.space(5);
  const meta = [
    incident?.sampleSource && `Sample source: ${incident.sampleSource}`,
    incident?.location && `Location: ${incident.location}`,
    incident?.sampleId && `Sample ID: ${incident.sampleId}`,
  ].filter(Boolean).join(" | ");
  w.runIn("INCIDENT AS REPORTED.", [incident?.scenario?.trim() || "[No incident scenario entered]", meta].filter(Boolean).join(" "), {
    size: 9, lineGap: 1.2, color: [60, 60, 60],
  });
}

/**
 * Build the memo, at the largest type size (12 pt down to 10 pt) that keeps it
 * on one page. Returns { doc, filename, pages, fontSize }; `pages` is above 1
 * only when the memo is too long even at 10 pt.
 */
export async function buildMemoPdf(data) {
  let doc;
  let fontSize = MEMO_SIZES[0];
  for (const size of MEMO_SIZES) {
    doc = await newDoc();
    fontSize = size;
    renderMemo(doc, data, size);
    if (doc.getNumberOfPages() === 1) break;
  }
  const pages = doc.getNumberOfPages();
  addPageNumbers(doc, "times", "MicroID Lab Guide - Commander's Risk Assessment Memo", { always: false });
  return { doc, filename: `MicroID_RiskMemo_${slug(data.cadet.name)}_${localDateStamp()}.pdf`, pages, fontSize };
}

/** Hand the finished PDF to the user: share sheet on phones, download elsewhere. */
export async function deliverPdf({ doc, filename }) {
  return deliverFile(doc.output("blob"), filename, "application/pdf");
}
