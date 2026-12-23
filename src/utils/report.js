// MicroID Lab Guide — report data shared by the on-screen data sheet, the PDFs
// and the print fallback. Pure functions: no React, no store access.

import { tests } from "../data/tests";
import { organisms } from "../data/organisms";
import { UNCLEAR } from "./decisionEngine";
import { splitCandidates, poolStatus } from "./courseConfig";

export const COURSE_TITLE = "Bio 431: Microbiology Lab";
export const DEPARTMENT = "USAFA Department of Biology";

const testDef = (id) => tests.find((t) => t.id === id);
export const testName = (id) => testDef(id)?.name || id;

/** "Voges-Proskauer (VP) Test" → "Voges-Proskauer", for running text. */
export const shortTestName = (id) =>
  testName(id).replace(/\s*\([^)]*\)/g, "").replace(/\s+Test$/i, "").trim();

/** A recorded result as plain words. KIA is spelled out the way it is read at the bench. */
export function formatResult(result, testId) {
  if (result === null || result === undefined) return "";
  if (typeof result !== "object") return String(result);
  if (testId === "kia" || "slant" in result || "butt" in result) {
    const color = (v) => (v === "acid" ? "yellow" : "red");
    return [
      result.slant && `${color(result.slant)} slant`,
      result.butt && `${color(result.butt)} butt`,
      result.gas && (result.gas === "positive" ? "gas" : "no gas"),
      result.h2s && (result.h2s === "positive" ? "black (H2S)" : "no black"),
    ].filter(Boolean).join(", ");
  }
  return Object.entries(result).map(([k, v]) => `${k}: ${v}`).join(", ");
}

const shortDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { day: "numeric", month: "short" });
};
export { shortDate };

/** "Doe, Jane A" → "Jane A Doe". Names typed any other way are left alone. */
export function memoName(name) {
  const parts = String(name || "").split(",").map((p) => p.trim());
  return parts.length === 2 && parts[0] && parts[1] ? `${parts[1]} ${parts[0]}` : String(name || "").trim();
}

/** Both partners' names, for headers and signature blocks. */
export function pairNames(cadetName, partnerName) {
  const names = [cadetName, partnerName].map((n) => String(n || "").trim()).filter(Boolean);
  return { names, joined: names.join(" and ") };
}

/**
 * Everything the data sheet says about the tests: one row per test that was
 * planned or run, oldest first.
 *
 * state: { testResults, testPlan, eliminatedEntries, candidateIds, gramStain,
 *          endosporeResult, acidFastResult, capsuleResult }
 * Returns {
 *   rows: [{ testId, name, reason, plannedAt, revisedAt, status, result,
 *            recordedAt, notes, history: [{ result, recordedAt, notes }],
 *            ruledOut: [organism names], reasonAfterResult }],
 *   pool: [...poolStatus rows] | null,   // null when the course sets no pool
 *   otherFits: [organism names],         // candidates outside the pool
 *   poolFits: [organism names],
 * }
 */
export function buildReport(state, poolIds = []) {
  const {
    testResults = {}, testPlan = {}, eliminatedEntries = [], candidateIds = [], gramStain = {},
    endosporeResult = null, acidFastResult = null, capsuleResult = null,
  } = state;
  const { inPool, other, usesPool } = splitCandidates(candidateIds, poolIds);
  const pool = new Set(poolIds);
  const nameOf = (id) => organisms.find((o) => o.id === id)?.name || id;

  // A stain entered on the Phase 1 screen has no test entry of its own.
  const phase1Stains = { endosporeStain: endosporeResult, acidFastStain: acidFastResult, capsuleStain: capsuleResult };

  const ids = [...new Set([...Object.keys(testPlan), ...Object.keys(testResults)])];
  const rows = ids.map((testId) => {
    const entry = testResults[testId];
    const plan = testPlan[testId];
    const history = (entry?.history || []).map((h) => ({
      result: formatResult(h.result, testId), recordedAt: h.recordedAt, notes: h.notes || "",
    }));
    const firstRead = entry ? history[0]?.recordedAt || entry.recordedAt : null;
    const stain = !entry ? phase1Stains[testId] : null;
    const result = entry ? formatResult(entry.result, testId) : stain || "";
    const ruledOut = eliminatedEntries
      .filter((e) => e.eliminatedBy === testId && (!usesPool || pool.has(e.organismId)))
      .map((e) => e.name);
    return {
      testId,
      name: testName(testId),
      reason: plan?.reason?.trim() || "",
      plannedAt: plan?.plannedAt || null,
      revisedAt: plan?.updatedAt && shortDate(plan.updatedAt) !== shortDate(plan.plannedAt) ? plan.updatedAt : null,
      status: entry ? (entry.result === UNCLEAR ? "unclear" : "read") : stain ? "read" : "planned",
      result,
      recordedAt: entry?.recordedAt || null,
      notes: entry?.notes || "",
      history,
      ruledOut,
      // The reason is meant to come before the test. Say so when it did not.
      reasonAfterResult: !!(plan?.plannedAt && firstRead && plan.plannedAt > firstRead),
      sortKey: plan?.plannedAt && firstRead ? (plan.plannedAt < firstRead ? plan.plannedAt : firstRead) : plan?.plannedAt || firstRead || "",
    };
  });
  rows.sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));

  return {
    rows,
    pool: usesPool ? poolStatus(poolIds, gramStain, candidateIds, eliminatedEntries) : null,
    poolFits: inPool.map(nameOf),
    otherFits: (usesPool ? other : []).map(nameOf),
  };
}

// The part of a composite test that disagreed, in bench terms
const PART_LABELS = {
  kia: { glucoseFermentation: "glucose, butt", lactoseFermentation: "lactose, slant", h2s: "H2S, blackening" },
  macconkey: { lactoseFermentation: "lactose" },
  mannitolSalt: { mannitolFermentation: "mannitol" },
  thioglycollate: { oxygenRequirement: "oxygen use" },
};

/** One line of evidence for a pool organism: why it is still in, or what ruled it out. */
export function poolEvidence(row) {
  if (row.status === "fits") return "Fits every result recorded so far";
  if (row.by === "Gram stain") return `Gram stain: this organism is ${row.expected}; recorded ${row.observed}`;
  const part = PART_LABELS[row.by]?.[row.characteristic];
  return `${shortTestName(row.by)}${part ? ` (${part})` : ""}: this organism is typically ${row.expected}; recorded ${row.observed}`;
}

/**
 * The results on record as one sentence, for the memo's evidence paragraph.
 * Unclear reads are left out: they are not evidence.
 */
export function resultsOnRecord(state) {
  const { gramStain = {}, endosporeResult, acidFastResult, capsuleResult, testResults = {} } = state;
  const parts = [];
  if (gramStain.reaction) {
    parts.push(
      [`Gram-${gramStain.reaction}`, gramStain.shape, gramStain.arrangement && `in ${gramStain.arrangement}`]
        .filter(Boolean).join(" ")
    );
  }
  if (endosporeResult && !testResults.endosporeStain) parts.push(`endospore stain ${endosporeResult}`);
  if (acidFastResult && !testResults.acidFastStain) parts.push(`acid-fast stain ${acidFastResult}`);
  if (capsuleResult && !testResults.capsuleStain) parts.push(`capsule stain ${capsuleResult}`);
  for (const [testId, entry] of Object.entries(testResults)) {
    if (!entry || entry.result === UNCLEAR) continue;
    const value = formatResult(entry.result, testId);
    parts.push(typeof entry.result === "object" ? `${shortTestName(testId)}: ${value}` : `${shortTestName(testId)} ${value}`);
  }
  return parts.join("; ");
}

/** Word count for the memo boxes. */
export const countWords = (s) => (String(s || "").trim().match(/\S+/g) || []).length;
