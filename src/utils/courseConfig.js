// MicroID Lab Guide — Course configuration (tests stocked + unknown pool)
// Pure helpers: no React, no store access.

import { tests } from "../data/tests";
import { organisms } from "../data/organisms";
import { getFlowchartId, getFlowchartById } from "../data/flowcharts";
import { resultMatches, knownValue, testCharacteristics, sectionTests, shapesCompatible, rankTests } from "./decisionEngine";
import { nextFlowchartTest } from "./flowPath";

// The Gram stain drives all routing and can never be switched off.
export const REQUIRED_TEST_IDS = ["gramStain"];

// Tests an instructor can switch on/off. The ORDER of this list (and of
// organisms.js) defines the class-code bit positions — only ever append new
// entries to the END of tests.js / organisms.js, or previously shared class
// codes will decode incorrectly.
export const CONFIGURABLE_TESTS = tests.filter((t) => !REQUIRED_TEST_IDS.includes(t.id));

// ─── Unknown pool ────────────────────────────────────────────────
export const DEFAULT_POOL_IDS = organisms.filter((o) => o.isAssignableUnknown).map((o) => o.id);

/** Keep only ids that are real organisms. */
export function sanitizePool(ids) {
  const valid = new Set(organisms.map((o) => o.id));
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => valid.has(id)))];
}

/** Resolve the active pool: the instructor's override, or the built-in default. */
export function getPoolIds(poolOverride) {
  return Array.isArray(poolOverride) ? sanitizePool(poolOverride) : DEFAULT_POOL_IDS;
}

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

// ─── Class codes ─────────────────────────────────────────────────
const toMask = (list, ids) => {
  let mask = 0n;
  list.forEach((item, i) => {
    if (ids.includes(item.id)) mask |= 1n << BigInt(i);
  });
  return mask;
};
const fromMask = (list, mask) => list.filter((_, i) => (mask >> BigInt(i)) & 1n).map((x) => x.id);
const parse36 = (str) => {
  let n = 0n;
  for (const ch of str) n = n * 36n + BigInt(parseInt(ch, 36));
  return n;
};

/**
 * Encode the course setup as a short class code.
 *   "MID-<tests>"          tests switched off, default pool
 *   "MID-<tests>-<pool>"   plus a custom unknown pool
 */
export function encodeClassCode(disabledIds, poolOverride = null) {
  let code = `MID-${toMask(CONFIGURABLE_TESTS, disabledIds || []).toString(36).toUpperCase()}`;
  if (Array.isArray(poolOverride) && !sameSet(sanitizePool(poolOverride), DEFAULT_POOL_IDS)) {
    code += `-${toMask(organisms, poolOverride).toString(36).toUpperCase()}`;
  }
  return code;
}

/**
 * Decode a class code → { disabledTests, poolOverride } (poolOverride is null
 * when the code carries no custom pool), or null if the code is invalid.
 */
export function decodeClassCode(code) {
  const m = String(code || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .match(/^MID-?([0-9A-Z]{1,12})(?:-([0-9A-Z]{1,12}))?$/);
  if (!m) return null;
  const testMask = parse36(m[1]);
  if (testMask >> BigInt(CONFIGURABLE_TESTS.length) !== 0n) return null; // bits beyond known tests
  let poolOverride = null;
  if (m[2] !== undefined) {
    const poolMask = parse36(m[2]);
    if (poolMask >> BigInt(organisms.length) !== 0n) return null;
    poolOverride = fromMask(organisms, poolMask);
  }
  return { disabledTests: fromMask(CONFIGURABLE_TESTS, testMask), poolOverride };
}

/** Keep only ids that are real, configurable tests. */
export function sanitizeDisabled(ids) {
  const valid = new Set(CONFIGURABLE_TESTS.map((t) => t.id));
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => valid.has(id)))];
}

// ─── Identifiability check ───────────────────────────────────────
const definite = (v) => v !== undefined && v !== null && v !== "variable";

/**
 * Can two organisms in the same flowchart section be told apart with the tests
 * that are still available? Returns the id of one separating test, or null.
 * Any stocked test counts, the section's own tests first.
 */
function separatingTest(a, b, sectionId, disabled) {
  const { main, other } = sectionTests(sectionId, [...disabled]);
  for (const testId of [...main, ...other]) {
    for (const char of testCharacteristics(testId)) {
      const va = knownValue(a, char);
      const vb = knownValue(b, char);
      if (definite(va) && definite(vb) && !resultMatches(va, vb)) return testId;
    }
  }
  return null;
}

/**
 * For a given set of unavailable tests, list the organism pairs that can no
 * longer be separated. `pool` is an array of organism ids to check, or "all"
 * for the whole database. Returns [{ a, b, sectionId }] (organism objects).
 */
export function findUnresolvablePairs(disabledIds, pool = DEFAULT_POOL_IDS) {
  const disabled = new Set(disabledIds);
  const list = pool === "all" ? organisms : organisms.filter((o) => pool.includes(o.id));
  const pairs = [];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.gramReaction !== b.gramReaction) continue;
      const sa = getFlowchartId(a.gramReaction, a.shape);
      const sb = getFlowchartId(b.gramReaction, b.shape);
      if (sa !== sb) continue;
      if (!separatingTest(a, b, sa, disabled)) pairs.push({ a, b, sectionId: sa });
    }
  }
  return pairs;
}

// ─── Candidates and the unknown pool ─────────────────────────────
const byId = Object.fromEntries(organisms.map((o) => [o.id, o]));

/**
 * Split the engine's remaining candidates into those in the course's unknown
 * pool and the rest of the database. `usesPool` is false when counting by pool
 * would tell the student nothing new: no pool is set, or the pool is the whole
 * database.
 */
export function splitCandidates(candidateIds = [], poolIds = []) {
  const pool = new Set(poolIds);
  const inPool = candidateIds.filter((id) => pool.has(id));
  const other = candidateIds.filter((id) => !pool.has(id));
  const usesPool = pool.size > 0 && pool.size < organisms.length;
  return { inPool, other, usesPool };
}

/**
 * Which candidates should the "best next test" ranking split?
 * While two or more pool organisms remain, the pool: those are the organisms
 * the student has to tell apart. Otherwise every remaining candidate.
 * `prefer: "all"` ranks against the whole database regardless — for practice
 * on a known organism that is not in the pool, or to chase a contaminant.
 */
export function rankingBasis(candidateIds = [], poolIds = [], prefer = "pool") {
  const { inPool, usesPool } = splitCandidates(candidateIds, poolIds);
  return prefer !== "all" && usesPool && inPool.length >= 2
    ? { scope: "pool", ids: inPool }
    : { scope: "all", ids: candidateIds };
}

/**
 * The ranked list of next tests for the testing screen.
 *
 * While the student is separating pool organisms, the flowchart's next branch
 * leads the list when it separates them: oxidase before KIA for a
 * Gram-negative rod, the endospore stain for a Gram-positive rod. This is the
 * route the course teaches and the instructor key follows. KIA alone would
 * separate the four pool Gram-negative rods, so it stays second with its
 * higher score in view.
 *
 * Against the full database the list is a pure ranking: there the flowchart's
 * order is a long way round, and practice on a known organism is about
 * finding the shortest route.
 *
 * flowState: { testResults, endosporeResult, acidFastResult, gramStain }
 * Returns { rankings, scope }.
 */
export function nextTestRanking(candidateIds = [], options = {}) {
  const { poolIds = [], prefer = "pool", testedIds = [], sectionId = null, disabledIds = [], flowState = {} } = options;
  const basis = rankingBasis(candidateIds, poolIds, prefer);
  if (!sectionId) return { rankings: [], scope: basis.scope };
  const lead = basis.scope === "pool" ? nextFlowchartTest(getFlowchartById(sectionId), flowState) : null;
  return { rankings: rankTests(basis.ids, testedIds, sectionId, disabledIds, lead), scope: basis.scope };
}

const gramLabel = (reaction, shape) =>
  [reaction ? `Gram-${reaction}` : "", shape || ""].filter(Boolean).join(" ") || "not recorded";

/**
 * Where each pool organism stands against what has been recorded.
 * Returns [{ id, name, status: "fits" | "ruledOut", by, byTestId, expected, observed }]
 *   by       — "Gram stain" or the id of the test that ruled it out
 *   byTestId — the test id when a test did it, else null
 */
export function poolStatus(poolIds = [], gramStain = {}, candidateIds = [], eliminatedEntries = []) {
  const still = new Set(candidateIds);
  return organisms
    .filter((o) => poolIds.includes(o.id))
    .map((o) => {
      if (still.has(o.id)) return { id: o.id, name: o.name, status: "fits" };
      const entry = eliminatedEntries.find((e) => e.organismId === o.id);
      if (entry) {
        return {
          id: o.id, name: o.name, status: "ruledOut", by: entry.eliminatedBy, byTestId: entry.eliminatedBy,
          characteristic: entry.characteristic, expected: String(entry.expected), observed: String(entry.observed),
        };
      }
      // Not a candidate and no test ruled it out: the Gram stain did.
      const gramMismatch =
        (gramStain.reaction && o.gramReaction !== gramStain.reaction) ||
        !shapesCompatible(gramStain.shape, o.shape, o.altShapes);
      return {
        id: o.id, name: o.name, status: "ruledOut", by: "Gram stain", byTestId: gramMismatch ? "gramStain" : null,
        expected: gramLabel(o.gramReaction, o.shape), observed: gramLabel(gramStain.reaction, gramStain.shape),
      };
    });
}

export const organismName = (id) => byId[id]?.name || id;
