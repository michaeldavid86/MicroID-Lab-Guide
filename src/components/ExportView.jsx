import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useSessionStore } from "../stores/useSessionStore";
import { organisms } from "../data/organisms";
import { Download, FileText, Shield, AlertTriangle, CheckCircle2, ArrowRight, Printer, Loader2 } from "lucide-react";
import Card from "./shared/Card";
import { buildDataSheetPdf, buildMemoPdf, deliverPdf, MEMO_SECTIONS, unknownLabel } from "../utils/pdfExport";
import { buildReport, resultsOnRecord, pairNames, poolEvidence, shortDate, countWords, memoName, COURSE_TITLE, DEPARTMENT } from "../utils/report";
import { usePoolIds } from "../utils/usePool";

// Escape user-typed text before it is written into the print window's HTML,
// so characters like < > & " display literally instead of being parsed as markup.
const esc = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
const escMultiline = (v) => esc(v).replace(/\n/g, "<br>");
// Photos are only ever embedded from image data URLs.
const safeImgSrc = (u) => (typeof u === "string" && u.startsWith("data:image/") ? esc(u) : "");

// What each memo box is for, in the project guide's words.
const MEMO_HELP = {
  bottomLine: {
    label: "1. Bottom line",
    help: "Two sentences: what the organism is, and what the commander should do.",
    placeholder: "It is ... The commander should ...",
    rows: 3,
  },
  evidence: {
    label: "2. Evidence",
    help: "The two or three results that carry the identification, in plain words a non-scientist can follow.",
    placeholder: "We know this because ...",
    rows: 4,
  },
  risk: {
    label: "3. Risk",
    help: "What this organism can and cannot do to these people in this situation. Neither alarm nor dismissal.",
    placeholder: "For the people in this situation, this organism ...",
    rows: 4,
  },
  recommendation: {
    label: "4. Recommendation",
    help: "What to do now and what to do later, in proportion to the risk.",
    placeholder: "Now: ... Later: ...",
    rows: 4,
  },
  limits: {
    label: "5. Limits",
    help: "How sure you are, and what evidence would change your advice.",
    placeholder: "We are ... sure because ... Our advice would change if ...",
    rows: 3,
  },
};

// Print fallback for the data sheet (used when the PDF cannot be created)
function printDataSheet(data) {
  const win = window.open("", "_blank");
  if (!win) return false; // pop-up blocked
  const { cadet, incident, gram, morphology, finalId, org, customOrgName, testPhotos, report } = data;
  const { names, joined } = pairNames(cadet.name, cadet.partner);

  const row = (label, value) => value
    ? `<tr><td style="color:#64748b;padding:4px 8px;border-bottom:1px solid #f1f5f9;width:180px;font-size:12px;">${esc(label)}</td><td style="padding:4px 8px;border-bottom:1px solid #f1f5f9;font-size:12px;font-weight:500;">${esc(value)}</td></tr>`
    : "";
  const cell = (v) => `<td style="padding:4px 6px;border-bottom:1px solid #e2e8f0;font-size:11px;vertical-align:top;">${v}</td>`;
  const th = (v) => `<th style="padding:4px 6px;background:#f1f5f9;font-size:11px;text-align:left;color:#475569;">${esc(v)}</th>`;

  const planRows = (report?.rows || []).map((r, i) => {
    const reason = r.reason
      ? `${esc(r.reason)}${r.plannedAt ? ` <span style="color:#64748b;">[written ${esc(shortDate(r.plannedAt))}${r.reasonAfterResult ? ", after the result" : ""}${r.revisedAt ? `; revised ${esc(shortDate(r.revisedAt))}` : ""}]</span>` : ""}`
      : `<span style="color:#94a3b8;">(no reason recorded)</span>`;
    const result = r.status === "planned"
      ? `<span style="color:#94a3b8;">Planned, not yet read</span>`
      : [
          `<strong>${esc(r.result)}</strong>${r.recordedAt ? ` [${esc(shortDate(r.recordedAt))}]` : ""}${r.status === "unclear" ? " — repeat needed" : ""}`,
          r.notes ? `Notes: ${esc(r.notes)}` : "",
          ...r.history.map((h) => `Earlier read: ${esc(h.result)}${h.recordedAt ? ` [${esc(shortDate(h.recordedAt))}]` : ""}${h.notes ? ` (${esc(h.notes)})` : ""}`),
        ].filter(Boolean).join("<br>");
    return `<tr>${cell(i + 1)}${cell(esc(r.name))}${cell(reason)}${cell(result)}${cell(r.ruledOut.length ? `<em>${esc(r.ruledOut.join("; "))}</em>` : "—")}</tr>`;
  }).join("");

  const poolRows = (report?.pool || []).map((p) =>
    `<tr>${cell(`<em>${esc(p.name)}</em>`)}${cell(p.status === "fits" ? "Still fits" : "Ruled out")}${cell(esc(poolEvidence(p)))}</tr>`
  ).join("");

  const photos = Object.values(testPhotos || {}).filter((p) => safeImgSrc(p?.dataUrl));

  win.document.write(`
<!DOCTYPE html>
<html>
<head>
  <title>Bio 431 — Unknown Bacterial Identification Data Sheet</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; color: #1e293b; }
    h1 { font-size: 18px; border-bottom: 3px solid #003087; padding-bottom: 8px; color: #003087; }
    h2 { font-size: 14px; color: #003087; margin-top: 20px; margin-bottom: 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    td { vertical-align: top; }
    .header-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; }
    .header-field { background: #f8fafc; padding: 8px; border-radius: 4px; }
    .header-field label { font-size: 10px; color: #94a3b8; display: block; }
    .incident { background: #fff7ed; border: 1px solid #fed7aa; padding: 12px; border-radius: 6px; margin-bottom: 16px; }
    .final-id { background: #f0fdf4; border: 2px solid #86efac; padding: 12px; border-radius: 6px; margin-bottom: 16px; }
    @media print { body { margin: 10px; } tr { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <h1>Bio 431: Unknown Bacterial Identification — Data Sheet</h1>
  <p style="font-size:11px;color:#94a3b8;margin-bottom:16px;">${esc(DEPARTMENT)} · ${esc(COURSE_TITLE)}</p>

  <div class="header-grid">
    <div class="header-field"><label>${names.length > 1 ? "Cadets" : "Cadet"}</label><div>${esc(joined) || "—"}</div></div>
    <div class="header-field"><label>Lab Section</label><div>${esc(cadet.section) || "—"}</div></div>
    <div class="header-field"><label>Culture Number</label><div>${esc(cadet.cultureNumber) || "—"}</div></div>
    <div class="header-field"><label>Date</label><div>${new Date().toLocaleDateString()}</div></div>
  </div>

  ${incident.scenario ? `
  <div class="incident">
    <strong style="font-size:12px;color:#9a3412;">Incident Report</strong>
    <p style="margin:6px 0 0;font-size:12px;">${escMultiline(incident.scenario)}</p>
    ${incident.sampleSource ? `<p style="font-size:11px;color:#64748b;margin:4px 0 0;">Source: ${esc(incident.sampleSource)} | Location: ${esc(incident.location) || "N/A"} | Sample ID: ${esc(incident.sampleId) || "N/A"}</p>` : ""}
  </div>` : ""}

  ${(org || customOrgName) ? `
  <div class="final-id">
    <strong style="font-size:12px;color:#166534;">Final Identification${finalId.confirmed ? "" : " (proposed, not yet confirmed)"}</strong>
    <p style="margin:6px 0 0;font-size:16px;font-style:italic;font-weight:bold;color:#003087;">${esc(org ? org.name : customOrgName)}</p>
    <p style="font-size:11px;color:#64748b;margin:4px 0 0;">${org ? `BSL-${org.bslLevel} | ` : ""}How sure: ${esc(finalId.confidence) || "—"}</p>
    ${finalId.notes ? `<p style="font-size:12px;margin:6px 0 0;">${escMultiline(finalId.notes)}</p>` : ""}
  </div>` : ""}

  <h2>Morphological Characteristics</h2>
  <table>
    ${row("Gram Reaction", gram.reaction)}
    ${row("Cell Shape", gram.shape)}
    ${row("Arrangement", gram.arrangement)}
    ${row("Endospore", morphology.endospore)}
    ${row("Acid-Fast", morphology.acidFast)}
    ${row("Capsule", morphology.capsule)}
    ${row("Gram Stain Notes", gram.notes)}
  </table>

  <h2>Colony Description</h2>
  <table>
    ${row("Colony Size", morphology.colony?.size)}
    ${row("Colony Shape", morphology.colony?.shape)}
    ${row("Margin", morphology.colony?.margin)}
    ${row("Elevation", morphology.colony?.elevation)}
    ${row("Surface Texture", morphology.colony?.surfaceTexture)}
    ${row("Pigment", morphology.colony?.pigment)}
    ${row("Opacity", morphology.colony?.opacity)}
    ${row("Growth Medium", morphology.colony?.growthMedium)}
  </table>

  <h2>Test Plan and Results</h2>
  ${planRows
    ? `<table><tr>${th("#")}${th("Test")}${th("Why this test")}${th("Result")}${th("Ruled out")}</tr>${planRows}</table>`
    : `<p style="font-size:12px;color:#94a3b8;">No tests planned or recorded.</p>`}

  ${poolRows ? `
  <h2>Unknown Pool: Evidence For and Against Each Organism</h2>
  <table><tr>${th("Organism")}${th("Status")}${th("Evidence")}</tr>${poolRows}</table>
  ${report.otherFits.length ? `<p style="font-size:11px;color:#64748b;">Organisms outside the pool that also fit these results: <em>${esc(report.otherFits.join("; "))}</em>.</p>` : ""}` : ""}

  ${photos.length > 0 ? `
  <h2>Lab Photo Documentation</h2>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px;">
    ${photos.map((photo) => `
    <div style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;page-break-inside:avoid;">
      <img src="${safeImgSrc(photo.dataUrl)}" alt="${esc(photo.caption || photo.testName)}" style="width:100%;display:block;max-height:160px;object-fit:cover;" />
      <div style="padding:6px 8px;">
        <p style="font-size:11px;font-weight:bold;margin:0 0 2px;color:#1e293b;">${esc(photo.testName)}</p>
        ${photo.recordedResult ? `<p style="font-size:10px;color:#64748b;margin:0 0 2px;">Result: <strong>${esc(photo.recordedResult)}</strong></p>` : ""}
        ${photo.caption ? `<p style="font-size:10px;color:#64748b;margin:0;font-style:italic;">${esc(photo.caption)}</p>` : ""}
      </div>
    </div>`).join("")}
  </div>` : ""}

  <p style="font-size:10px;color:#94a3b8;margin-top:24px;border-top:1px solid #e2e8f0;padding-top:8px;">
    Generated by MicroID Lab Guide · Bio 431 USAFA · ${new Date().toLocaleString()}
  </p>
</body>
</html>`);
  win.document.close();
  setTimeout(() => win.print(), 500);
}

// Print fallback for the memo
function printMemo(data) {
  const { cadet, incident, org, customOrgName, finalId, onRecord, memo } = data;
  const win = window.open("", "_blank");
  if (!win) return false; // pop-up blocked
  const names = pairNames(cadet.name, cadet.partner).names.map(memoName);
  const joined = names.join(" and ");
  const section = cadet.section ? `Bio 431 Section ${cadet.section}` : "Bio 431";
  const idName = org ? org.name : customOrgName;
  const blank = `<span style="color:#777;font-style:italic;">[Not yet written]</span>`;

  win.document.write(`
<!DOCTYPE html>
<html>
<head>
  <title>Commander's Risk Assessment Memo</title>
  <style>
    body { font-family: "Times New Roman", serif; margin: 40px; color: #000; max-width: 700px; font-size: 12pt; line-height: 1.3; }
    h1 { font-size: 13pt; text-align: center; text-transform: uppercase; font-weight: bold; margin: 0; }
    .subhead { text-align: center; margin-bottom: 12px; }
    .date { text-align: right; margin-bottom: 8px; }
    p { margin: 0 0 8px; }
    .record { font-size: 10.5pt; color: #444; }
    .sig { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 36px; }
    .sig div { border-top: 1px solid #000; padding-top: 2px; }
    .incident { border-top: 1px solid #999; margin-top: 14px; padding-top: 6px; font-size: 9pt; color: #333; }
    @media print { body { margin: 20px; } }
  </style>
</head>
<body>
  <h1>Department of the Air Force</h1>
  <div class="subhead">${esc(DEPARTMENT)} — ${esc(COURSE_TITLE)}</div>
  <div class="date">${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}</div>

  <p><strong>MEMORANDUM FOR</strong>&nbsp; ${esc((memo.recipient || "").trim().toUpperCase()) || "<em>[the commander named in your scenario]</em>"}</p>
  <p><strong>FROM:</strong>&nbsp; ${esc(joined) || "[Cadet names]"}, ${esc(section)}</p>
  <p style="margin-bottom:14px;"><strong>SUBJECT:</strong>&nbsp; Identification and Risk Assessment, ${esc(unknownLabel(cadet.cultureNumber))}</p>

  ${MEMO_SECTIONS.map(({ key, heading }) => `
  <p><strong>${esc(heading)}</strong>&nbsp; ${(memo[key] || "").trim() ? escMultiline(memo[key].trim()) : blank}</p>
  ${key === "evidence" ? `<p class="record">On record in MicroID: ${idName ? `identified as <em>${esc(idName)}</em>${finalId.confidence ? ` (${esc(finalId.confidence)} confidence)` : ""}` : "no identification entered yet"}${onRecord ? `. Results: ${esc(onRecord)}` : ""}.</p>` : ""}`).join("")}

  <p style="font-size:11pt;margin-top:10px;"><strong>AI use:</strong>&nbsp; ${(memo.aiUse || "").trim() ? escMultiline(memo.aiUse.trim()) : `<span style="color:#777;font-style:italic;">[No statement entered]</span>`}</p>

  <div class="sig">
    ${(names.length ? names : ["[Cadet name]"]).slice(0, 2).map((n) => `<div>${esc(n)}<br>${esc(section)}</div>`).join("")}
  </div>
  <p style="font-size:11pt;margin-top:10px;">Attachment: Identification Data Sheet</p>

  <div class="incident">
    <strong>INCIDENT AS REPORTED.</strong>&nbsp; ${escMultiline(incident.scenario) || "[No incident scenario entered]"}
    ${[incident.sampleSource && `Sample source: ${esc(incident.sampleSource)}`, incident.location && `Location: ${esc(incident.location)}`, incident.sampleId && `Sample ID: ${esc(incident.sampleId)}`].filter(Boolean).join(" | ")}
  </div>
</body>
</html>`);
  win.document.close();
  setTimeout(() => win.print(), 500);
}

const inputCls =
  "w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:ring-2 focus:ring-usafa-blue outline-none";

export default function ExportView() {
  const navigate = useNavigate();
  const cadetName = useSessionStore((s) => s.cadetName);
  const partnerName = useSessionStore((s) => s.partnerName);
  const labSection = useSessionStore((s) => s.labSection);
  const cultureNumber = useSessionStore((s) => s.cultureNumber);
  const incident = useSessionStore((s) => s.incident);
  const gramStain = useSessionStore((s) => s.gramStain);
  const endosporeResult = useSessionStore((s) => s.endosporeResult);
  const acidFastResult = useSessionStore((s) => s.acidFastResult);
  const capsuleResult = useSessionStore((s) => s.capsuleResult);
  const colonyMorphology = useSessionStore((s) => s.colonyMorphology);
  const testResults = useSessionStore((s) => s.testResults);
  const testPlan = useSessionStore((s) => s.testPlan);
  const candidateIds = useSessionStore((s) => s.candidateIds);
  const eliminatedEntries = useSessionStore((s) => s.eliminatedEntries);
  const proposedOrganismId = useSessionStore((s) => s.proposedOrganismId);
  const customOrganismName = useSessionStore((s) => s.customOrganismName);
  const identificationConfirmed = useSessionStore((s) => s.identificationConfirmed);
  const identificationConfidence = useSessionStore((s) => s.identificationConfidence);
  const identificationNotes = useSessionStore((s) => s.identificationNotes);
  const testPhotos = useSessionStore((s) => s.testPhotos ?? {});
  const memo = useSessionStore((s) => s.memo);
  const setMemo = useSessionStore((s) => s.setMemo);
  const poolIds = usePoolIds();

  const [busy, setBusy] = useState(null); // "sheet" | "memo" | null
  const [pdfError, setPdfError] = useState(null);
  const [memoFit, setMemoFit] = useState(null); // { pages, fontSize } for the memo as written

  const org = proposedOrganismId ? organisms.find((o) => o.id === proposedOrganismId) : null;
  const orgName = org?.name || customOrganismName || "Not yet identified";

  const exportData = useMemo(() => {
    const state = { testResults, testPlan, eliminatedEntries, candidateIds, gramStain, endosporeResult, acidFastResult, capsuleResult };
    return {
      cadet: { name: cadetName, partner: partnerName, section: labSection, cultureNumber },
      incident,
      gram: gramStain,
      morphology: { endospore: endosporeResult, acidFast: acidFastResult, capsule: capsuleResult, colony: colonyMorphology },
      finalId: { confidence: identificationConfidence, notes: identificationNotes, confirmed: identificationConfirmed },
      org,
      customOrgName: customOrganismName,
      testResults,
      testPhotos,
      report: buildReport(state, [...poolIds]),
      onRecord: resultsOnRecord(state),
    };
  }, [
    cadetName, partnerName, labSection, cultureNumber, incident, gramStain, endosporeResult, acidFastResult,
    capsuleResult, colonyMorphology, identificationConfidence, identificationNotes, identificationConfirmed,
    org, customOrganismName, testResults, testPlan, eliminatedEntries, candidateIds, testPhotos, poolIds,
  ]);

  const memoWords = MEMO_SECTIONS.reduce((n, { key }) => n + countWords(memo[key]), 0);

  // Lay the memo out as it will print, a moment after typing stops, so the
  // cadets can see whether it still fits on the one page the guide allows.
  useEffect(() => {
    if (memoWords === 0) {
      setMemoFit(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const { pages, fontSize } = await buildMemoPdf({ ...exportData, memo });
        if (!cancelled) setMemoFit({ pages, fontSize });
      } catch {
        if (!cancelled) setMemoFit(null);
      }
    }, 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [exportData, memo, memoWords]);

  const printFallback = (print) => {
    setPdfError(null);
    let ok = false;
    try {
      ok = print() !== false;
    } catch (err) {
      console.error("Print failed:", err);
    }
    if (!ok) setPdfError("This device blocked the print window. Use the Download PDF button instead.");
  };

  // Build the PDF in the app and hand it to the device (share sheet on
  // phones, a normal download elsewhere).
  const downloadPdf = async (kind, build) => {
    if (busy) return;
    setBusy(kind);
    setPdfError(null);
    try {
      await deliverPdf(await build());
    } catch (err) {
      console.error("PDF export failed:", err);
      setPdfError("Couldn't create the PDF on this device. Use the Print option below instead.");
    } finally {
      setBusy(null);
    }
  };

  // Empty state — no investigation started
  if (!cadetName && !incident?.scenario) {
    return (
      <div className="flex flex-col items-center justify-center min-h-full gap-4 p-8 text-center">
        <div className="w-16 h-16 rounded-full bg-usafa-blue/10 dark:bg-usafa-blue/20 flex items-center justify-center">
          <Download className="w-8 h-8 text-usafa-blue dark:text-blue-400" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Nothing to Export Yet</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
            Complete your bacterial identification to generate the data sheet and Commander's Risk Assessment memo.
          </p>
        </div>
        <button
          onClick={() => navigate("/dashboard")}
          className="flex items-center gap-2 px-5 py-2.5 bg-usafa-blue hover:bg-usafa-blue-light text-white rounded-xl text-sm font-medium transition-colors"
        >
          Start New Investigation <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const rows = exportData.report.rows;
  const testsRead = rows.filter((r) => r.status !== "planned").length;
  const withoutReason = rows.filter((r) => !r.reason).length;
  const unclearLeft = rows.filter((r) => r.status === "unclear").length;
  const photosCount = Object.keys(testPhotos).length;
  const { names } = pairNames(cadetName, partnerName);

  const Check = ({ ok, children }) => (
    <div className="flex items-start gap-2">
      {ok
        ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500" />
        : <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-400" />}
      <span className="text-sm text-slate-700 dark:text-slate-300">{children}</span>
    </div>
  );

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
        <Download className="w-5 h-5 text-usafa-blue" />
        Export Investigation
      </h1>

      {/* Status summary */}
      <Card>
        <div className="space-y-2">
          <Check ok={names.length >= 2}>
            {names.length >= 2 ? `Both names entered: ${names.join(" and ")}` : "Only one name entered. Add your partner on the Dashboard (Edit incident report)."}
          </Check>
          <Check ok={!!gramStain.reaction && !!gramStain.arrangement}>
            Gram stain: {gramStain.reaction ? `Gram-${gramStain.reaction} ${gramStain.shape || ""}` : "not recorded"}
            {gramStain.reaction && !gramStain.arrangement && " (arrangement not recorded)"}
          </Check>
          <Check ok={testsRead > 0 && withoutReason === 0 && unclearLeft === 0}>
            {testsRead} test{testsRead !== 1 ? "s" : ""} read
            {withoutReason > 0 && `; ${withoutReason} with no reason recorded`}
            {unclearLeft > 0 && `; ${unclearLeft} still unclear`}
          </Check>
          <Check ok={!!(org || customOrganismName) && identificationConfirmed}>
            Identification: {orgName !== "Not yet identified" ? <em className="italic">{orgName}</em> : "not entered"}
            {(org || customOrganismName) && !identificationConfirmed && " (not yet confirmed)"}
          </Check>
          <div className="flex items-start gap-2">
            <CheckCircle2 className={`w-4 h-4 mt-0.5 flex-shrink-0 ${photosCount > 0 ? "text-green-500" : "text-slate-300 dark:text-slate-600"}`} />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              {photosCount} lab photo{photosCount !== 1 ? "s" : ""} attached
              {photosCount > 0 && <span className="text-xs text-slate-400 dark:text-slate-500 ml-1">(included in the data sheet)</span>}
            </span>
          </div>
        </div>
      </Card>

      {/* Data sheet */}
      <Card>
        <h2 className="font-semibold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
          <FileText className="w-4 h-4 text-usafa-blue" />
          Identification Data Sheet
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
          Stains, colony description, your test plan with the reason and result for each test, what each
          result ruled out, your identification, and your photos.
        </p>
        <button
          onClick={() => downloadPdf("sheet", () => buildDataSheetPdf(exportData))}
          disabled={!!busy}
          className="w-full flex items-center justify-center gap-2 bg-usafa-blue hover:bg-usafa-blue-light disabled:opacity-60 text-white font-medium py-3 rounded-xl transition-colors"
        >
          {busy === "sheet" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {busy === "sheet" ? "Creating PDF…" : "Download Data Sheet (PDF)"}
        </button>
        <button
          onClick={() => printFallback(() => printDataSheet(exportData))}
          className="w-full flex items-center justify-center gap-2 mt-2 text-sm text-slate-600 dark:text-slate-300 font-medium py-2 rounded-xl border border-slate-300 dark:border-slate-600 hover:border-usafa-blue transition-colors"
        >
          <Printer className="w-4 h-4" />
          Print instead
        </button>
        {pdfError && <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-2">{pdfError}</p>}
      </Card>

      {/* Risk assessment memo */}
      <Card>
        <h2 className="font-semibold text-slate-900 dark:text-slate-100 mb-1 flex items-center gap-2">
          <Shield className="w-4 h-4 text-red-500" />
          Commander's Risk Assessment Memo
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
          One page, to a reader who is not a scientist. The app adds the heading, your results on record,
          and the incident. You write the five parts below.
        </p>

        <div className="space-y-4 mb-4">
          <div>
            <label htmlFor="memo-recipient" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Memo to
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">The commander named in your scenario.</p>
            <input
              id="memo-recipient"
              type="text"
              value={memo.recipient || ""}
              onChange={(e) => setMemo({ recipient: e.target.value })}
              placeholder="e.g., Exercise Commander"
              className={inputCls}
            />
          </div>

          {MEMO_SECTIONS.map(({ key }) => {
            const { label, help, placeholder, rows: boxRows } = MEMO_HELP[key];
            const words = countWords(memo[key]);
            return (
              <div key={key}>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <label htmlFor={`memo-${key}`} className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {label}
                  </label>
                  <span className="text-xs text-slate-400 dark:text-slate-500 flex-shrink-0">{words} word{words !== 1 ? "s" : ""}</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">{help}</p>
                <textarea
                  id={`memo-${key}`}
                  value={memo[key] || ""}
                  onChange={(e) => setMemo({ [key]: e.target.value })}
                  placeholder={placeholder}
                  rows={boxRows}
                  className={`${inputCls} resize-y`}
                />
              </div>
            );
          })}

          <div>
            <label htmlFor="memo-ai" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Statement of AI use
            </label>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
              Say what AI was used for on this project, or write "None".
            </p>
            <textarea
              id="memo-ai"
              value={memo.aiUse || ""}
              onChange={(e) => setMemo({ aiUse: e.target.value })}
              placeholder='e.g., None. Or: "Used an AI assistant to check grammar in sections 3 and 4."'
              rows={2}
              className={`${inputCls} resize-y`}
            />
          </div>
        </div>

        {/* One-page check */}
        {memoWords > 0 && (
          <div
            role="status"
            className={`flex items-start gap-2 p-3 rounded-xl border text-sm mb-4 ${
              !memoFit
                ? "bg-slate-50 dark:bg-slate-700/50 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300"
                : memoFit.pages > 1
                ? "bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200"
                : memoFit.fontSize < 11
                ? "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200"
                : "bg-green-50 dark:bg-green-950/50 border-green-200 dark:border-green-800 text-green-800 dark:text-green-200"
            }`}
          >
            {memoFit && memoFit.pages === 1 && memoFit.fontSize >= 11
              ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
              : <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
            <span>
              {memoWords} words written.{" "}
              {!memoFit
                ? "Checking the length…"
                : memoFit.pages > 1
                ? `The memo runs to ${memoFit.pages} pages even in small type. It has to fit on one: shorten it.`
                : memoFit.fontSize < 11
                ? `It fits on one page only in small type (${memoFit.fontSize} point). Trim it if you can.`
                : `It fits on one page (${memoFit.fontSize}-point type).`}
            </span>
          </div>
        )}

        <button
          onClick={() => downloadPdf("memo", () => buildMemoPdf({ ...exportData, memo }))}
          disabled={!!busy}
          className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-medium py-3 rounded-xl transition-colors"
        >
          {busy === "memo" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {busy === "memo" ? "Creating PDF…" : "Download Risk Assessment Memo (PDF)"}
        </button>
        <button
          onClick={() => printFallback(() => printMemo({ ...exportData, memo }))}
          className="w-full flex items-center justify-center gap-2 mt-2 text-sm text-slate-600 dark:text-slate-300 font-medium py-2 rounded-xl border border-slate-300 dark:border-slate-600 hover:border-red-500 transition-colors"
        >
          <Printer className="w-4 h-4" />
          Print instead
        </button>
        {pdfError && <p role="alert" className="text-xs text-red-600 dark:text-red-400 mt-2">{pdfError}</p>}
      </Card>
    </div>
  );
}
