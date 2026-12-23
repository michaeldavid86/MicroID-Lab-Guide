// MicroID Lab Guide — Decision Engine
// Bio 431: Microbiology Lab | USAFA
// Pure functions for organism elimination and test discrimination value

import { organisms } from "../data/organisms";
import { tests, flowchartTestOrder } from "../data/tests";

// ─────────────────────────────────────────────────────────────────
// UNCLEAR RESULTS
// ─────────────────────────────────────────────────────────────────

/**
 * A test a student could not read is recorded as "unclear". It is kept on the
 * data sheet, but it never rules an organism out and the test stays on the
 * list of tests worth running (it has to be repeated).
 */
export const UNCLEAR = "unclear";
export const isDefiniteResult = (result) => result !== null && result !== undefined && result !== UNCLEAR;

// ─────────────────────────────────────────────────────────────────
// ORGANISM DATA LOOKUP
// ─────────────────────────────────────────────────────────────────

/**
 * What the database expects of an organism for one characteristic. Most live
 * in `characteristics`; a few are top-level fields on the organism.
 */
export function knownValue(org, char) {
  if (!org) return undefined;
  if (char === "oxygenRequirement") return org.oxygenRequirement;
  if (char === "endosporeStain") return typeof org.endosporeForming === "boolean" ? (org.endosporeForming ? "positive" : "negative") : undefined;
  if (char === "acidFastStain") return typeof org.acidFast === "boolean" ? (org.acidFast ? "positive" : "negative") : undefined;
  return org.characteristics?.[char];
}

/** The characteristics one test reports on (composite tests report several). */
export function testCharacteristics(testId) {
  if (testId === "kia") return ["glucoseFermentation", "lactoseFermentation", "h2s"];
  if (testId === "mannitolSalt") return ["mannitolFermentation"];
  if (testId === "macconkey") return ["lactoseFermentation"];
  if (testId === "thioglycollate") return ["oxygenRequirement"];
  return [testId];
}

const isDefiniteKnown = (v) => v !== undefined && v !== null && v !== "variable";

// ─────────────────────────────────────────────────────────────────
// RESULT COMPARISON
// ─────────────────────────────────────────────────────────────────

/**
 * Compare a known organism characteristic to a recorded test result.
 * Returns true if they are compatible (organism should NOT be eliminated).
 */
export function resultMatches(known, observed) {
  if (known === undefined || known === null) return true; // No data → keep
  if (known === "variable") return true; // Variable → always keep

  // Normalize to lowercase strings for comparison
  const k = String(known).toLowerCase().trim();
  const o = String(observed).toLowerCase().trim();

  if (k === o) return true;

  // Handle acid/fermentation aliases
  if ((k === "positive" || k === "acid" || k === "acid and gas") &&
      (o === "positive" || o === "acid" || o === "acid and gas")) return true;

  // Facultative and aerotolerant organisms both grow throughout a
  // thioglycollate tube and cannot be told apart by eye.
  if ((k === "facultative" || k === "aerotolerant") && (o === "facultative" || o === "aerotolerant")) return true;

  return false;
}

/**
 * Are an observed Gram-stain shape and an organism's stored shape compatible?
 * "rod" and "coccobacillus" are treated as mutually compatible (a coccobacillus
 * is a very short rod), in BOTH directions.
 */
export function shapesCompatible(observedShape, orgShape, altShapes = []) {
  if (!observedShape) return true;
  if (orgShape === observedShape) return true;
  if (altShapes.includes(observedShape)) return true; // per-organism allowance
  if (observedShape === "rod" && orgShape === "coccobacillus") return true;
  if (observedShape === "coccobacillus" && orgShape === "rod") return true;
  return false;
}

/**
 * Some recorded tests are composite (KIA) or selective-differential (MSA) and
 * have no 1:1 organism characteristic. Decompose an observed result into
 * [{ char, observed }] pairs the engine can compare against organism data.
 */
export function decomposeObservation(testId, observed) {
  // Mannitol Salt Agar → mannitol fermentation (yellow halo = acid). "No
  // growth" means the salt stopped the organism before it could show whether
  // it ferments mannitol, so it rules nothing out.
  if (testId === "mannitolSalt") {
    const v = String(observed).toLowerCase();
    if (v === "no growth") return [];
    return [{ char: "mannitolFermentation", observed: v === "positive" ? "acid" : "negative" }];
  }
  // Kligler's Iron Agar → glucose (butt), lactose (slant), and H₂S
  if (testId === "kia" && observed && typeof observed === "object") {
    const pairs = [];
    if (observed.butt) pairs.push({ char: "glucoseFermentation", observed: observed.butt === "acid" ? "acid" : "negative" });
    if (observed.slant) pairs.push({ char: "lactoseFermentation", observed: observed.slant === "acid" ? "acid" : "negative" });
    if (observed.h2s) pairs.push({ char: "h2s", observed: observed.h2s });
    return pairs;
  }
  // MacConkey agar → lactose fermentation (pink = acid). "No growth" says
  // nothing about lactose, so it rules nothing out.
  if (testId === "macconkey") {
    const v = String(observed).toLowerCase();
    if (v === "pink") return [{ char: "lactoseFermentation", observed: "acid" }];
    if (v === "colorless") return [{ char: "lactoseFermentation", observed: "negative" }];
    return [];
  }
  // Thioglycollate → oxygen requirement, from where the growth is
  if (testId === "thioglycollate") {
    const byGrowth = { "top only": "obligate aerobe", throughout: "facultative", "bottom only": "obligate anaerobe" };
    const v = byGrowth[String(observed).toLowerCase()];
    return v ? [{ char: "oxygenRequirement", observed: v }] : [];
  }
  return [{ char: testId, observed }];
}

// ─────────────────────────────────────────────────────────────────
// PHASE 1: GRAM STAIN FILTER
// ─────────────────────────────────────────────────────────────────

/**
 * Filter organisms by Gram stain result and morphology.
 * Returns array of organism IDs that match.
 */
export function filterByGramStain(gramReaction, shape) {
  return organisms.filter((org) => {
    if (gramReaction && org.gramReaction !== gramReaction) return false;
    if (!shapesCompatible(shape, org.shape, org.altShapes)) return false;
    return true;
  }).map((o) => o.id);
}

// ─────────────────────────────────────────────────────────────────
// PHASE 3: BIOCHEMICAL TEST ELIMINATION
// ─────────────────────────────────────────────────────────────────

// Stains that can be entered either in Phase 1 or as a Phase 3 test card.
const STAIN_TEST_IDS = ["endosporeStain", "acidFastStain"];

/**
 * Compare a boolean organism property (e.g. endosporeForming) to an observed
 * positive/negative result. Returns true if compatible (do NOT eliminate).
 */
function stainMatches(knownBool, observed) {
  if (knownBool === undefined || knownBool === null) return true; // no data → keep
  const expected = knownBool ? "positive" : "negative";
  return String(observed).toLowerCase().trim() === expected;
}

/**
 * Main elimination function.
 * Given gram stain data, all recorded biochemical results, and the Phase 1
 * stain observations (endospore, acid-fast, capsule), returns
 * { candidateIds, eliminatedEntries }.
 *
 * observations: { endospore, acidFast, capsule } — each "positive" | "negative" | null
 * eliminatedEntries: [{ organismId, name, eliminatedBy, expected, observed }]
 */
export function runElimination(gramReaction, gramShape, testResults, observations = {}) {
  const passedIds = new Set(filterByGramStain(gramReaction, gramShape));
  const eliminatedEntries = [];

  // For each recorded biochemical test, try to eliminate organisms.
  // Composite tests (KIA, MSA) are decomposed into their underlying characteristics.
  for (const [testId, entry] of Object.entries(testResults || {})) {
    const observed = entry?.result;
    if (!isDefiniteResult(observed)) continue; // not read yet, or recorded as unclear
    if (STAIN_TEST_IDS.includes(testId)) continue; // handled with the Phase 1 stains below
    const pairs = decomposeObservation(testId, observed);

    for (const org of organisms) {
      if (!passedIds.has(org.id)) continue; // Already eliminated

      for (const { char, observed: obsVal } of pairs) {
        if (obsVal === null || obsVal === undefined) continue;
        const known = knownValue(org, char);
        if (!resultMatches(known, obsVal)) {
          eliminatedEntries.push({
            organismId: org.id,
            name: org.name,
            eliminatedBy: testId,
            characteristic: char,
            expected: known ?? "no data",
            // For a composite test, report the part that disagreed
            observed: char !== testId ? obsVal : observed,
          });
          passedIds.delete(org.id);
          break; // one elimination per test per organism
        }
      }
    }
  }

  // Phase 1 stain observations — endospore and acid-fast map to top-level
  // organism booleans; capsule maps to a characteristics field.
  // A stain left "not performed" in Phase 1 can also be recorded as a Phase 3
  // test card; honour either entry so the candidates and flowchart agree.
  const stainObs = (phase1, testId) => phase1 || testResults?.[testId]?.result || null;
  const boolStains = [
    { observed: stainObs(observations.endospore, "endosporeStain"), prop: "endosporeForming", testId: "endosporeStain" },
    { observed: stainObs(observations.acidFast, "acidFastStain"), prop: "acidFast", testId: "acidFastStain" },
  ];
  for (const { observed, prop, testId } of boolStains) {
    if (observed !== "positive" && observed !== "negative") continue;
    for (const org of organisms) {
      if (!passedIds.has(org.id)) continue;
      const known = org[prop];
      if (!stainMatches(known, observed)) {
        eliminatedEntries.push({
          organismId: org.id,
          name: org.name,
          eliminatedBy: testId,
          characteristic: testId,
          expected: known ? "positive" : "negative",
          observed,
        });
        passedIds.delete(org.id);
      }
    }
  }

  // Capsule stain — only eliminates organisms with an explicit capsuleStain value
  if (observations.capsule === "positive" || observations.capsule === "negative") {
    for (const org of organisms) {
      if (!passedIds.has(org.id)) continue;
      const known = org.characteristics?.capsuleStain;
      if (!resultMatches(known, observations.capsule)) {
        eliminatedEntries.push({
          organismId: org.id,
          name: org.name,
          eliminatedBy: "capsuleStain",
          characteristic: "capsuleStain",
          expected: known ?? "no data",
          observed: observations.capsule,
        });
        passedIds.delete(org.id);
      }
    }
  }

  return {
    candidateIds: [...passedIds],
    eliminatedEntries,
  };
}

// ─────────────────────────────────────────────────────────────────
// INFORMATION GAIN / DISCRIMINATION VALUE
// ─────────────────────────────────────────────────────────────────

/**
 * Could organism `b` still be a candidate if `a` were the unknown and this
 * test read exactly as the database expects of `a`? They can be told apart
 * only where both have a definite, different expected result. An organism
 * with a variable result or no data is never ruled out by the test.
 */
function stillCandidate(a, b, chars) {
  for (const char of chars) {
    const va = knownValue(a, char);
    const vb = knownValue(b, char);
    if (isDefiniteKnown(va) && isDefiniteKnown(vb) && !resultMatches(vb, va)) return false;
  }
  return true;
}

/**
 * Discrimination value of one test for a set of remaining candidates:
 * the expected information gain, as a fraction (0–1) of the information
 * still needed to single out one organism.
 *
 * Every candidate is taken as equally likely to be the unknown. For each one
 * we count how many candidates would be left after the test, then average the
 * remaining uncertainty (log2 of that count). When every candidate has a
 * definite expected result this is the usual Shannon information gain of the
 * split. Organisms with variable results or no data stay in every branch,
 * because the engine never rules them out, so a test that half the candidates
 * have no data for scores low. Composite tests (KIA) are scored on all the
 * characteristics they report together.
 */
export function calcDiscriminationValue(testId, remainingIds) {
  const n = remainingIds.length;
  if (n <= 1) return 0;

  const idSet = new Set(remainingIds);
  const candidates = organisms.filter((o) => idSet.has(o.id));
  if (candidates.length <= 1) return 0;

  const chars = testCharacteristics(testId);
  const total = Math.log2(candidates.length);
  let remaining = 0;
  for (const a of candidates) {
    let left = 0;
    for (const b of candidates) if (stillCandidate(a, b, chars)) left++;
    remaining += Math.log2(left);
  }
  const gain = total - remaining / candidates.length;
  return Math.min(1, Math.max(0, gain / total));
}

/**
 * The tests a student can record in one flowchart section, given what the
 * classroom stocks: the section's own tests in flowchart order (`main`), then
 * every other stocked test (`other`), so that any medium on the supply bench
 * can be recorded even where the flowchart does not call for it.
 */
export function sectionTests(flowchartSectionId, unavailableIds = []) {
  const off = new Set(unavailableIds);
  const order = flowchartTestOrder[flowchartSectionId] || [];
  const inOrder = new Set(order);
  return {
    main: order.filter((id) => !off.has(id)),
    other: tests.filter((t) => t.id !== "gramStain" && !inOrder.has(t.id) && !off.has(t.id)).map((t) => t.id),
  };
}

/**
 * Rank all applicable untested tests by discrimination value.
 * Returns array sorted descending: [{ testId, testName, discriminationValue, label }]
 *
 * `leadTestId` names the flowchart's next branch. It is placed first, marked
 * `flowchartStep`, when it would separate these candidates; a branch that
 * every candidate would pass the same way is not promoted. Its score and
 * label are left as they are, so the list still shows how well it splits.
 */
export function rankTests(remainingIds, testedIds, flowchartSectionId, unavailableIds = [], leadTestId = null) {
  const n = remainingIds.length;
  if (n <= 1) return [];

  // Tests the instructor has marked as not stocked are never recommended.
  const { main, other } = sectionTests(flowchartSectionId, unavailableIds);
  const untested = [...main, ...other].filter((id) => !testedIds.includes(id));

  const ranked = untested.map((testId) => {
    const testDef = tests.find((t) => t.id === testId);
    const dv = calcDiscriminationValue(testId, remainingIds);
    return {
      testId,
      testName: testDef?.name || testId,
      discriminationValue: Math.round(dv * 100), // 0–100
      label: dv > 0.6 ? "high" : dv > 0.3 ? "medium" : dv > 0 ? "low" : "none",
    };
  });

  const lead = leadTestId ? ranked.find((r) => r.testId === leadTestId && r.discriminationValue > 0) : null;
  if (lead) lead.flowchartStep = true;

  // Stable sort: the flowchart's branch first, then ties keep the flowchart order
  return ranked.sort(
    (a, b) => (b.flowchartStep ? 1 : 0) - (a.flowchartStep ? 1 : 0) || b.discriminationValue - a.discriminationValue
  );
}

// ─────────────────────────────────────────────────────────────────
// SANITY CHECK
// ─────────────────────────────────────────────────────────────────

/**
 * Cross-validate all recorded results against a proposed organism.
 * Returns { passed, score, conflicts }
 *
 * conflicts: [{ test, testName, expected, observed, severity }]
 * severity: "critical" | "warning" | "info"
 */
export function runSanityCheck(proposedOrganismId, gramReaction, gramShape, testResults, observations = {}) {
  const org = organisms.find((o) => o.id === proposedOrganismId);
  if (!org) return { passed: false, score: 0, conflicts: [{ test: "organism", testName: "Organism Lookup", expected: "valid ID", observed: "not found", severity: "critical" }] };

  const conflicts = [];

  // Check gram reaction
  if (gramReaction && org.gramReaction !== gramReaction) {
    conflicts.push({
      test: "gramReaction",
      testName: "Gram Reaction",
      expected: org.gramReaction,
      observed: gramReaction,
      severity: "critical",
    });
  }

  // Check cell shape (rod/coccobacillus compatible in both directions)
  if (gramShape && !shapesCompatible(gramShape, org.shape, org.altShapes)) {
    conflicts.push({
      test: "gramShape",
      testName: "Cell Shape",
      expected: org.shape,
      observed: gramShape,
      severity: "critical",
    });
  }

  // Check Phase 1 stain observations against the proposed organism
  const stainChecks = [
    { observed: observations.endospore || testResults?.endosporeStain?.result || null, prop: "endosporeForming", testName: "Endospore Stain" },
    { observed: observations.acidFast || testResults?.acidFastStain?.result || null, prop: "acidFast", testName: "Acid-Fast Stain" },
  ];
  for (const { observed, prop, testName } of stainChecks) {
    if (observed !== "positive" && observed !== "negative") continue;
    const known = org[prop];
    if (known === undefined || known === null) continue;
    if ((known ? "positive" : "negative") !== observed) {
      conflicts.push({
        test: prop,
        testName,
        expected: known ? "positive" : "negative",
        observed,
        severity: "warning",
      });
    }
  }

  // Check each biochemical test result (composite tests decomposed)
  for (const [testId, entry] of Object.entries(testResults || {})) {
    const observed = entry?.result;
    if (!isDefiniteResult(observed)) continue; // an unclear read is not evidence either way
    if (STAIN_TEST_IDS.includes(testId)) continue; // checked with the stains above
    const testName = tests.find((t) => t.id === testId)?.name || testId;

    for (const { char, observed: obsVal } of decomposeObservation(testId, observed)) {
      if (obsVal === null || obsVal === undefined) continue;
      const known = knownValue(org, char);
      if (known === undefined || known === null) continue;

      if (known === "variable") {
        conflicts.push({ test: char, testName, expected: "variable (strain-dependent)", observed: obsVal, severity: "info" });
        continue;
      }
      if (!resultMatches(known, obsVal)) {
        conflicts.push({ test: char, testName, expected: known, observed: obsVal, severity: "warning" });
      }
    }
  }

  const critical = conflicts.filter((c) => c.severity === "critical").length;
  const warnings = conflicts.filter((c) => c.severity === "warning").length;
  const infos = conflicts.filter((c) => c.severity === "info").length;

  // Absolute penalties so that adding conflicts always lowers the score
  // (dividing by a growing denominator previously let the score rise).
  const score = Math.max(0, 100 - (critical * 40 + warnings * 12 + infos * 3));

  return {
    passed: critical === 0 && warnings === 0,
    score,
    conflicts,
    criticalCount: critical,
    warningCount: warnings,
    infoCount: infos,
    summary:
      critical > 0
        ? `${critical} critical conflict${critical > 1 ? "s" : ""} — Gram stain or morphology does not match ${org.name}.`
        : warnings > 0
        ? `${warnings} biochemical mismatch${warnings > 1 ? "es" : ""} found. ~10% of strains deviate from typical results — rerun suspect tests before concluding.`
        : "All recorded results are consistent with the proposed identification.",
  };
}

/**
 * Get full organism objects for an array of IDs.
 */
export function getOrganismsByIds(ids) {
  return organisms.filter((o) => ids.includes(o.id));
}
