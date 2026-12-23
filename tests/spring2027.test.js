// Bio 431, Spring 2027: the course setup, the unknown project's shortest
// plans, and the records the project guide asks the app to keep.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { organisms } from "../src/data/organisms.js";
import { tests } from "../src/data/tests.js";
import { DEFAULT_UNAVAILABLE_TESTS } from "../src/data/courseConfig.js";
import {
  runElimination, rankTests, calcDiscriminationValue, sectionTests, runSanityCheck, isDefiniteResult, UNCLEAR,
  knownValue, testCharacteristics,
} from "../src/utils/decisionEngine.js";
import {
  DEFAULT_POOL_IDS, CONFIGURABLE_TESTS, encodeClassCode, decodeClassCode, findUnresolvablePairs,
  splitCandidates, rankingBasis, nextTestRanking, poolStatus,
} from "../src/utils/courseConfig.js";
import { getFlowchartId, getFlowchartById } from "../src/data/flowcharts.js";
import { nextFlowchartTest } from "../src/utils/flowPath.js";
import { buildReport, resultsOnRecord, formatResult, poolEvidence, pairNames, memoName } from "../src/utils/report.js";
import { buildMemoPdf, buildDataSheetPdf, unknownLabel } from "../src/utils/pdfExport.js";
import { useSessionStore, normalizeMemo } from "../src/stores/useSessionStore.js";
import { gradeSnapshot } from "../src/utils/grading.js";
import { deliverFile, localDateStamp } from "../src/utils/deliverFile.js";

const POOL = [
  "bacillus-subtilis", "listeria-innocua", "staphylococcus-epidermidis", "micrococcus-luteus",
  "klebsiella-aerogenes", "citrobacter-freundii", "serratia-marcescens", "alcaligenes-faecalis",
];
const OFF = DEFAULT_UNAVAILABLE_TESTS;
const kia = (slant, butt, gas, h2s) => ({ slant, butt, gas, h2s });
const res = (pairs) => Object.fromEntries(pairs.map(([id, result]) => [id, { result, notes: "", recordedAt: "2027-04-20T16:00:00.000Z" }]));
const poolLeft = (gram, shape, results, obs = {}) =>
  splitCandidates(runElimination(gram, shape, results, obs).candidateIds, POOL).inPool;

describe("Spring 2027 course setup", () => {
  it("defaults to the eight-organism pool, all held as BSL-1 strains", () => {
    expect([...DEFAULT_POOL_IDS].sort()).toEqual([...POOL].sort());
    for (const id of POOL) expect(organisms.find((o) => o.id === id).bslLevel, id).toBe(1);
  });

  it("stocks exactly the tests on the supply bench", () => {
    const ids = new Set(tests.map((t) => t.id));
    for (const id of OFF) expect(ids.has(id), id).toBe(true);
    const on = tests.map((t) => t.id).filter((id) => !OFF.includes(id)).sort();
    expect(on).toEqual([
      "gramStain", "endosporeStain", "acidFastStain", "capsuleStain", "catalase", "oxidase", "urease", "indole",
      "methylRed", "vogesProskauer", "citrate", "nitrateReduction", "h2s", "motility", "kia", "mannitolSalt",
      "growthIn65NaCl", "novobiocin", "hemolysis", "gelatinase", "amylase", "macconkey", "thioglycollate",
    ].sort());
  });

  it("keeps new tests at the end, so earlier class codes still decode", () => {
    expect(tests.slice(-2).map((t) => t.id)).toEqual(["macconkey", "thioglycollate"]);
    // the provisional code handed out before the two tests were added
    const old = decodeClassCode("MID-282O5EK4G-X2BMJR6");
    expect(old.disabledTests.sort()).toEqual([...OFF].sort());
    expect(old.poolOverride.sort()).toEqual([...POOL].sort());
  });

  it("gives the default setup a short class code that round-trips", () => {
    const code = encodeClassCode(OFF, null);
    expect(code).toBe("MID-282O5EK4G");
    expect(decodeClassCode(code)).toEqual({ disabledTests: expect.any(Array), poolOverride: null });
    expect(decodeClassCode(code).disabledTests.sort()).toEqual([...OFF].sort());
    expect(CONFIGURABLE_TESTS.length).toBe(tests.length - 1);
  });

  it("can tell every pair of pool organisms apart with the stocked tests", () => {
    expect(findUnresolvablePairs(OFF, POOL)).toEqual([]);
  });

  it("lets any stocked test be recorded in any section", () => {
    for (const section of ["gramPositiveRod", "gramPositiveCoccus", "gramNegativeRod"]) {
      const { main, other } = sectionTests(section, OFF);
      const all = [...main, ...other];
      expect(new Set(all).size).toBe(all.length);
      for (const t of tests) {
        if (t.id === "gramStain" || OFF.includes(t.id)) continue;
        expect(all, `${section}: ${t.id}`).toContain(t.id);
      }
      for (const id of OFF) expect(all).not.toContain(id);
    }
    expect(sectionTests("gramNegativeRod", OFF).main).toContain("catalase"); // Lesson 29, Table 3
  });
});

describe("the instructor key's shortest plans", () => {
  const plans = {
    "klebsiella-aerogenes": ["negative", "rod", [["oxidase", "negative"], ["kia", kia("acid", "acid", "positive", "negative")]]],
    "micrococcus-luteus": ["positive", "coccus", [["oxidase", "positive"]]],
    "bacillus-subtilis": ["positive", "rod", [["endosporeStain", "positive"]]],
    "alcaligenes-faecalis": ["negative", "rod", [["oxidase", "positive"]]],
    "staphylococcus-epidermidis": ["positive", "coccus", [["oxidase", "negative"]]],
  };

  it.each(Object.entries(plans))("%s is the one pool organism left", (id, [gram, shape, steps]) => {
    expect(poolLeft(gram, shape, res(steps))).toEqual([id]);
  });

  it("confirming tests agree with the organism they confirm", () => {
    const confirm = {
      "klebsiella-aerogenes": ["negative", "rod", [["vogesProskauer", "positive"], ["motility", "positive"], ["indole", "negative"], ["h2s", "negative"], ["citrate", "positive"]]],
      "micrococcus-luteus": ["positive", "coccus", [["nitrateReduction", "negative"], ["thioglycollate", "top only"]]],
      "bacillus-subtilis": ["positive", "rod", [["amylase", "positive"], ["vogesProskauer", "positive"]]],
      "alcaligenes-faecalis": ["negative", "rod", [["kia", kia("alkaline", "alkaline", "negative", "negative")]]],
      "staphylococcus-epidermidis": ["positive", "coccus", [["mannitolSalt", "negative"], ["nitrateReduction", "positive"], ["novobiocin", "sensitive"]]],
    };
    for (const [id, [gram, shape, steps]] of Object.entries(confirm)) {
      const results = res(steps);
      expect(runElimination(gram, shape, results, {}).candidateIds, id).toContain(id);
      expect(runSanityCheck(id, gram, shape, results, {}).warningCount, id).toBe(0);
    }
  });

  it("reads the Gram stain the way Lesson 32 teaches it: eight candidates become two or four", () => {
    expect(poolLeft("negative", "rod", {})).toHaveLength(4);
    expect(poolLeft("positive", "rod", {})).toHaveLength(2);
    expect(poolLeft("positive", "coccus", {})).toHaveLength(2);
  });

  it("gives the Lesson 29 key its numbers for Escherichia coli", () => {
    const count = (steps) => runElimination("negative", "rod", res(steps), {}).candidateIds;
    expect(count([])).toHaveLength(14);
    expect(count([["indole", "positive"]])).toHaveLength(5);
    expect(count([["indole", "positive"], ["kia", kia("acid", "acid", "positive", "negative")]])).toEqual(["escherichia-coli"]);
    // the other order is just as short
    expect(count([["kia", kia("acid", "acid", "positive", "negative")], ["indole", "positive"]])).toEqual(["escherichia-coli"]);
  });
});

describe("ranking tests against the pool", () => {
  const gnr = runElimination("negative", "rod", {}, {}).candidateIds;

  it("ranks against the pool while two or more pool organisms remain", () => {
    const basis = rankingBasis(gnr, POOL);
    expect(basis.scope).toBe("pool");
    expect(basis.ids).toHaveLength(4);
    const one = runElimination("negative", "rod", res([["oxidase", "positive"]]), {}).candidateIds;
    expect(rankingBasis(one, POOL).scope).toBe("all");
    expect(rankingBasis(gnr, organisms.map((o) => o.id)).scope).toBe("all"); // no real pool set
    expect(rankingBasis(gnr, []).scope).toBe("all");
  });

  it("scores a test by the information it gains", () => {
    const pool = rankingBasis(gnr, POOL).ids;
    // oxidase splits the four 1 : 3
    const expected = (2 - 0.75 * Math.log2(3)) / 2;
    expect(calcDiscriminationValue("oxidase", pool)).toBeCloseTo(expected, 6);
    // KIA separates all four on its own
    expect(calcDiscriminationValue("kia", pool)).toBeCloseTo(1, 6);
    // every pool Gram-negative rod is catalase-positive: the test tells you nothing
    expect(calcDiscriminationValue("catalase", pool)).toBe(0);
    // an even split of two is a full bit
    expect(calcDiscriminationValue("endosporeStain", ["bacillus-subtilis", "listeria-innocua"])).toBeCloseTo(1, 6);
    expect(calcDiscriminationValue("thioglycollate", ["micrococcus-luteus", "staphylococcus-epidermidis"])).toBeCloseTo(1, 6);
  });

  it("does not credit a test for organisms it has no data on", () => {
    // gelatinase is known for only two of the four pool Gram-negative rods
    const pool = rankingBasis(gnr, POOL).ids;
    expect(calcDiscriminationValue("gelatinase", pool)).toBeLessThan(0.3);
  });

  it("labels a test every candidate would pass as no discrimination, and never ranks an unstocked test", () => {
    const pool = rankingBasis(gnr, POOL).ids;
    const ranked = rankTests(pool, [], "gramNegativeRod", OFF);
    expect(ranked[0].testId).toBe("kia");
    expect(ranked.find((r) => r.testId === "catalase").label).toBe("none");
    for (const r of ranked) expect(OFF).not.toContain(r.testId);
  });
});

describe("the flowchart's branch leads the list against the pool", () => {
  // What the testing screen lists after these results, as the store works it out
  const next = (gram, shape, steps = [], obs = {}, prefer = "pool") => {
    const results = res(steps);
    const tested = Object.keys(results).filter((id) => isDefiniteResult(results[id].result));
    if (obs.endospore) tested.push("endosporeStain");
    return nextTestRanking(runElimination(gram, shape, results, obs).candidateIds, {
      poolIds: POOL,
      prefer,
      testedIds: tested,
      sectionId: getFlowchartId(gram, shape),
      disabledIds: OFF,
      flowState: { testResults: results, endosporeResult: obs.endospore || null, acidFastResult: null, gramStain: { reaction: gram, shape } },
    });
  };
  const led = (list) => list.rankings.filter((r) => r.flowchartStep).map((r) => r.testId);

  it("Gram-negative rod: oxidase first, then KIA, as the instructor key has it", () => {
    const start = next("negative", "rod");
    expect(start.scope).toBe("pool");
    expect(start.rankings[0]).toMatchObject({ testId: "oxidase", flowchartStep: true, label: "medium" });
    expect(start.rankings[1]).toMatchObject({ testId: "kia", label: "high" });
    expect(led(start)).toEqual(["oxidase"]);

    // Unknown #1: oxidase negative leaves the three enterics. Motility is the
    // flowchart's next branch, but all three are motile, so KIA is first.
    const enterics = next("negative", "rod", [["oxidase", "negative"]]);
    expect(nextFlowchartTest(getFlowchartById("gramNegativeRod"), { testResults: res([["oxidase", "negative"]]) })).toBe("motility");
    expect(enterics.rankings[0].testId).toBe("kia");
    expect(led(enterics)).toEqual([]);
    expect(poolLeft("negative", "rod", res([["oxidase", "negative"], ["kia", kia("acid", "acid", "positive", "negative")]]))).toEqual(["klebsiella-aerogenes"]);

    // Unknown #4: oxidase positive leaves one pool organism. Nothing leads.
    const nonFermenter = next("negative", "rod", [["oxidase", "positive"]]);
    expect(nonFermenter.scope).toBe("all");
    expect(led(nonFermenter)).toEqual([]);
  });

  it("Gram-positive rod: the endospore stain first", () => {
    const start = next("positive", "rod");
    expect(start.rankings[0]).toMatchObject({ testId: "endosporeStain", flowchartStep: true });
    expect(led(next("positive", "rod", [], { endospore: "positive" }))).toEqual([]);
  });

  it("Gram-positive coccus: both pool cocci pass catalase, so it is not put first", () => {
    const start = next("positive", "coccus");
    expect(nextFlowchartTest(getFlowchartById("gramPositiveCoccus"), {})).toBe("catalase");
    expect(led(start)).toEqual([]);
    expect(start.rankings[0].testId).toBe("oxidase");
    expect(start.rankings.find((r) => r.testId === "catalase").label).toBe("none");
  });

  it("keeps a branch in the lead while its result is unclear", () => {
    const repeat = next("negative", "rod", [["oxidase", UNCLEAR]]);
    expect(repeat.rankings[0]).toMatchObject({ testId: "oxidase", flowchartStep: true });
  });

  it("never leads with a test that is not stocked or is already read", () => {
    const pool = rankingBasis(runElimination("negative", "rod", {}, {}).candidateIds, POOL).ids;
    expect(rankTests(pool, [], "gramNegativeRod", [...OFF, "oxidase"], "oxidase")[0].testId).toBe("kia");
    const read = rankTests(pool, ["oxidase"], "gramNegativeRod", OFF, "oxidase");
    expect(read.map((r) => r.testId)).not.toContain("oxidase");
    expect(read.some((r) => r.flowchartStep)).toBe(false);
  });

  it("stays a pure ranking against the full database", () => {
    const all = next("negative", "rod", [], {}, "all");
    expect(all.scope).toBe("all");
    expect(led(all)).toEqual([]);
    expect(all.rankings[0].testId).toBe("kia");
  });

  it("the session store hands the same list to the testing screen", () => {
    const store = useSessionStore.getState();
    store.resetSession();
    useSessionStore.getState().setGramStain({ reaction: "negative", shape: "rod" });
    const first = useSessionStore.getState().testRankings;
    expect(first[0]).toMatchObject({ testId: "oxidase", flowchartStep: true });
    expect(first[1].testId).toBe("kia");
    useSessionStore.getState().recordTestResult("oxidase", "negative", "");
    expect(useSessionStore.getState().testRankings[0].testId).toBe("kia");
    useSessionStore.getState().resetSession();
  });
});

describe("unclear results and repeats", () => {
  it("an unclear read rules nothing out and is not held against an identification", () => {
    const clear = runElimination("negative", "rod", {}, {}).candidateIds;
    const unclear = runElimination("negative", "rod", res([["oxidase", UNCLEAR], ["kia", UNCLEAR]]), {}).candidateIds;
    expect(unclear).toEqual(clear);
    expect(runSanityCheck("klebsiella-aerogenes", "negative", "rod", res([["oxidase", UNCLEAR]]), {}).conflicts).toHaveLength(0);
  });

  it("maps the two new media onto what they show", () => {
    expect(poolLeft("positive", "coccus", res([["thioglycollate", "top only"]]))).toEqual(["micrococcus-luteus"]);
    expect(poolLeft("positive", "coccus", res([["thioglycollate", "throughout"]]))).toEqual(["staphylococcus-epidermidis"]);
    expect(poolLeft("negative", "rod", res([["macconkey", "pink"]]))).not.toContain("serratia-marcescens");
    expect(poolLeft("negative", "rod", res([["macconkey", "colorless"]]))).not.toContain("klebsiella-aerogenes");
    expect(poolLeft("negative", "rod", res([["macconkey", "no growth"]]))).toHaveLength(4);
  });

  it("mannitol salt agar: no growth rules nothing out", () => {
    expect(tests.find((t) => t.id === "mannitolSalt").possibleResults).toEqual(["positive", "negative", "no growth"]);
    // A Gram-negative rod streaked on mannitol salt agar: the salt stops it
    const none = res([["mannitolSalt", "no growth"]]);
    expect(poolLeft("negative", "rod", none)).toHaveLength(4);
    expect(runSanityCheck("klebsiella-aerogenes", "negative", "rod", none, {}).conflicts).toHaveLength(0);
    expect(poolLeft("positive", "rod", none)).toHaveLength(2);
    // Growth with the medium still red is evidence about mannitol
    const red = res([["mannitolSalt", "negative"]]);
    expect(poolLeft("positive", "coccus", red)).toContain("staphylococcus-epidermidis");
    expect(runElimination("positive", "coccus", red, {}).candidateIds).not.toContain("staphylococcus-aureus");
    expect(poolLeft("positive", "coccus", res([["mannitolSalt", "positive"]]))).not.toContain("staphylococcus-epidermidis");
  });
});

// ─── Final check of the unknowns ──────────────────────────────────
// What a pair would record if the organism behaved exactly as the database
// says, in the words the result buttons use. Null where the database holds no
// definite answer.
const definite = (v) => v !== undefined && v !== null && v !== "variable";
const isAcid = (v) => v === "acid" || v === "acid and gas" || v === "positive";
function expectedObservation(org, testId) {
  const k = (c) => knownValue(org, c);
  if (testId === "kia") {
    const g = k("glucoseFermentation"), l = k("lactoseFermentation"), h = k("h2s");
    if (!definite(g)) return null;
    return {
      butt: isAcid(g) ? "acid" : "alkaline",
      slant: definite(l) ? (isAcid(l) ? "acid" : "alkaline") : null,
      gas: g === "acid and gas" || l === "acid and gas" ? "positive" : "negative",
      h2s: definite(h) ? h : null,
    };
  }
  if (testId === "mannitolSalt") {
    if (org.gramReaction === "negative") return "no growth";
    const v = k("mannitolFermentation");
    return definite(v) ? (isAcid(v) ? "positive" : "negative") : null;
  }
  if (testId === "macconkey") {
    if (org.gramReaction === "positive") return "no growth";
    const v = k("lactoseFermentation");
    return definite(v) ? (isAcid(v) ? "pink" : "colorless") : null;
  }
  if (testId === "thioglycollate") {
    return { "obligate aerobe": "top only", facultative: "throughout", aerotolerant: "throughout", "obligate anaerobe": "bottom only" }[k("oxygenRequirement")] || null;
  }
  const v = k(testCharacteristics(testId)[0]);
  return definite(v) ? v : null;
}

describe("final check of the unknowns", () => {
  const stocked = tests.filter((t) => t.id !== "gramStain" && !OFF.includes(t.id));
  const pool = POOL.map((id) => organisms.find((o) => o.id === id));

  it("no stocked test can rule out a pool organism that behaves as expected", () => {
    let checked = 0;
    for (const org of pool) {
      for (const t of stocked) {
        const observed = expectedObservation(org, t.id);
        if (observed === null) continue;
        const where = `${org.name}, ${t.id} = ${JSON.stringify(observed)}`;
        // the result has to be one of the buttons on the screen
        if (typeof t.possibleResults[0] === "string") expect(t.possibleResults, where).toContain(observed);
        const results = res([[t.id, observed]]);
        expect(runElimination(org.gramReaction, org.shape, results, {}).candidateIds, where).toContain(org.id);
        expect(runSanityCheck(org.id, org.gramReaction, org.shape, results, {}).conflicts, where).toHaveLength(0);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("the tests the app puts first lead each pool organism to itself, by the key's route", () => {
    const routes = {};
    for (const org of pool) {
      const results = {};
      const route = [];
      for (let step = 0; step < 6; step++) {
        const { candidateIds } = runElimination(org.gramReaction, org.shape, results, {});
        if (splitCandidates(candidateIds, POOL).inPool.length <= 1) break;
        const { rankings } = nextTestRanking(candidateIds, {
          poolIds: POOL,
          testedIds: Object.keys(results),
          sectionId: getFlowchartId(org.gramReaction, org.shape),
          disabledIds: OFF,
          flowState: { testResults: results, gramStain: { reaction: org.gramReaction, shape: org.shape } },
        });
        const first = rankings.find((r) => r.discriminationValue > 0);
        results[first.testId] = { result: expectedObservation(org, first.testId) };
        route.push(first.testId);
      }
      expect(poolLeft(org.gramReaction, org.shape, results), org.name).toEqual([org.id]);
      routes[org.id] = route;
    }
    expect(routes).toEqual({
      "klebsiella-aerogenes": ["oxidase", "kia"], // Unknown #1
      "micrococcus-luteus": ["oxidase"], // Unknown #2
      "bacillus-subtilis": ["endosporeStain"], // Unknown #3
      "alcaligenes-faecalis": ["oxidase"], // Unknown #4
      "staphylococcus-epidermidis": ["oxidase"], // Unknown #5
      "citrobacter-freundii": ["oxidase", "kia"], // spare
      "serratia-marcescens": ["oxidase", "kia"], // spare
      "listeria-innocua": ["endosporeStain"],
    });
  });
});

describe("the session record", () => {
  const store = useSessionStore;
  beforeEach(() => {
    store.getState().resetSession();
    store.getState().setGramStain({ reaction: "negative", shape: "rod", arrangement: "singles" });
    store.getState().setFlowchartSection("gramNegativeRod");
  });

  it("keeps an unclear read when the test is repeated", () => {
    const s = store.getState();
    s.setTestPlan("oxidase", "Separates Alcaligenes from the three enterics");
    s.recordTestResult("oxidase", UNCLEAR, "faint color at 40 s");
    expect(store.getState().candidateIds).toHaveLength(14);
    expect(store.getState().testRankings.map((r) => r.testId)).toContain("oxidase"); // still worth running
    s.recordTestResult("oxidase", "negative", "");
    const entry = store.getState().testResults.oxidase;
    expect(entry.result).toBe("negative");
    expect(entry.history).toEqual([expect.objectContaining({ result: UNCLEAR, notes: "faint color at 40 s" })]);
    expect(store.getState().candidateIds).not.toContain("alcaligenes-faecalis");
    // saving the same result again is not a repeat
    s.recordTestResult("oxidase", "negative", "");
    expect(store.getState().testResults.oxidase.history).toHaveLength(1);
  });

  it("ranks by the pool and says so", () => {
    expect(store.getState().rankingScope).toBe("pool");
    expect(store.getState().testRankings.slice(0, 2).map((r) => r.testId)).toEqual(["oxidase", "kia"]);
    store.getState().recordTestResult("oxidase", "positive");
    expect(store.getState().rankingScope).toBe("all");
  });

  it("carries the plan, the partner and the memo through a backup", () => {
    const s = store.getState();
    s.setCadetInfo({ cadetName: "Doe, Jane", partnerName: "Roe, Sam", labSection: "T3/4", cultureNumber: "1" });
    s.setTestPlan("kia", "Splits all four");
    s.recordTestResult("kia", UNCLEAR);
    s.recordTestResult("kia", kia("acid", "acid", "positive", "negative"));
    s.setMemo({ bottomLine: "It is Klebsiella aerogenes.", aiUse: "None" });
    const snapshot = JSON.parse(JSON.stringify(store.getState().getSnapshot()));
    store.getState().resetSession();
    expect(store.getState().testPlan).toEqual({});
    store.getState().loadSession(snapshot);
    const after = store.getState();
    expect(after.partnerName).toBe("Roe, Sam");
    expect(after.testPlan.kia.reason).toBe("Splits all four");
    expect(after.testResults.kia.history[0].result).toBe(UNCLEAR);
    expect(after.memo.bottomLine).toBe("It is Klebsiella aerogenes.");
    expect(after.memo.aiUse).toBe("None");
    expect(gradeSnapshot(snapshot, []).partnerName).toBe("Roe, Sam");
  });

  it("drops anything malformed from a backup's plan and history", () => {
    store.getState().loadSession({
      _microidBackup: true, sessionId: "X",
      testPlan: { kia: { reason: "ok" }, bad: "nope", worse: { reason: 4 } },
      testResults: { kia: { result: "unclear", history: [{ result: "unclear" }, "junk", { notes: "no result" }] }, none: { notes: "x" } },
      memo: "not an object",
    });
    const s = store.getState();
    expect(Object.keys(s.testPlan)).toEqual(["kia"]);
    expect(s.testResults.kia.history).toEqual([{ result: "unclear", notes: "" }]);
    expect(s.testResults.none).toBeUndefined();
    expect(s.memo.risk).toBe("");
  });

  it("moves a two-box memo from before 2027 into the new boxes", () => {
    const memo = normalizeMemo({ operationalThreatAssessment: "old risk", recommendedCountermeasures: "old advice", additionalNotes: "old notes" });
    expect(memo).toMatchObject({ risk: "old risk", recommendation: "old advice", limits: "old notes", bottomLine: "", aiUse: "" });
    expect(normalizeMemo({ risk: "new", operationalThreatAssessment: "old" }).risk).toBe("new");
  });
});

describe("the data sheet", () => {
  const results = {
    oxidase: { result: "negative", notes: "", recordedAt: "2027-04-20T16:00:00.000Z" },
    kia: {
      result: kia("acid", "acid", "positive", "negative"), notes: "read at 22 h", recordedAt: "2027-04-26T16:00:00.000Z",
      history: [{ result: UNCLEAR, notes: "", recordedAt: "2027-04-21T16:00:00.000Z" }],
    },
  };
  const plan = {
    oxidase: { reason: "Separates Alcaligenes from the enterics", plannedAt: "2027-04-16T16:30:00.000Z" },
    kia: { reason: "Splits the three enterics", plannedAt: "2027-04-16T16:31:00.000Z" },
    vogesProskauer: { reason: "Confirm", plannedAt: "2027-04-26T16:10:00.000Z" },
    citrate: { reason: "Written late", plannedAt: "2027-04-28T16:00:00.000Z" },
  };
  results.citrate = { result: "positive", notes: "", recordedAt: "2027-04-27T16:00:00.000Z" };
  const gramStain = { reaction: "negative", shape: "rod", arrangement: "singles" };
  const { candidateIds, eliminatedEntries } = runElimination("negative", "rod", results, {});
  const report = buildReport({ testResults: results, testPlan: plan, eliminatedEntries, candidateIds, gramStain }, POOL);

  it("lists every test planned or run, oldest first, with its reason and what it ruled out", () => {
    expect(report.rows.map((r) => r.testId)).toEqual(["oxidase", "kia", "vogesProskauer", "citrate"]);
    const [ox, k, vp, cit] = report.rows;
    expect(ox).toMatchObject({ status: "read", result: "negative", ruledOut: ["Alcaligenes faecalis"] });
    expect(k.result).toBe("yellow slant, yellow butt, gas, no black");
    expect(k.history).toEqual([expect.objectContaining({ result: UNCLEAR })]);
    expect(k.ruledOut.sort()).toEqual(["Citrobacter freundii", "Serratia marcescens"]);
    expect(vp).toMatchObject({ status: "planned", result: "", reasonAfterResult: false });
    expect(cit.reasonAfterResult).toBe(true); // the reason was written after the result
  });

  it("accounts for every organism in the pool", () => {
    expect(report.pool).toHaveLength(8);
    expect(report.poolFits).toEqual(["Klebsiella aerogenes"]);
    const by = Object.fromEntries(report.pool.map((p) => [p.id, p]));
    expect(by["klebsiella-aerogenes"].status).toBe("fits");
    expect(by["bacillus-subtilis"]).toMatchObject({ status: "ruledOut", by: "Gram stain" });
    expect(poolEvidence(by["bacillus-subtilis"])).toContain("Gram-positive rod");
    expect(by["alcaligenes-faecalis"]).toMatchObject({ status: "ruledOut", by: "oxidase" });
    expect(poolEvidence(by["alcaligenes-faecalis"])).toBe("Oxidase: this organism is typically positive; recorded negative");
    expect(report.otherFits.length).toBeGreaterThan(0); // organisms outside the pool that also fit
    expect(poolStatus(POOL, gramStain, candidateIds, eliminatedEntries)).toEqual(report.pool);
  });

  it("writes results in plain words and leaves unclear reads out of the evidence", () => {
    expect(formatResult("positive")).toBe("positive");
    expect(formatResult(kia("alkaline", "acid", "negative", "positive"), "kia")).toBe("red slant, yellow butt, no gas, black (H2S)");
    const line = resultsOnRecord({ gramStain, testResults: { ...results, urease: { result: UNCLEAR } } });
    expect(line).toContain("Gram-negative rod in singles");
    expect(line).toContain("Oxidase negative");
    expect(line).not.toContain("unclear");
    expect(pairNames("Doe, Jane", " Roe, Sam ").joined).toBe("Doe, Jane and Roe, Sam");
    expect(memoName("Doe, Jane A")).toBe("Jane A Doe");
    expect(memoName("Jane Doe")).toBe("Jane Doe");
    expect(memoName("Doe, Jr., Jane")).toBe("Doe, Jr., Jane");
    expect(unknownLabel("3")).toBe("Unknown #3");
    expect(unknownLabel("PRACTICE")).toBe("Unknown PRACTICE");
  });

  const words = (n) => Array.from({ length: n }, (_, i) => ["the", "trailer", "should", "come", "out", "of", "service", "today", "and", "be", "flushed"][i % 11]).join(" ");
  const scenario =
    "A bare-base exercise at a contingency location in the Pacific. One 400-gallon water trailer, a 'water buffalo', has supplied a tent city of 200 airmen for nine days. A routine field test on water from its spigot came back positive for coliforms, and the chlorine at the spigot read below the required level. Nobody has reported sick. Public health plated a second sample, and one kind of colony made up nearly all the growth. The exercise commander wants to know whether to take the trailer out of service, and how the last five days of the exercise go on if she does.";
  const data = (memo) => ({
    cadet: { name: "Doe, Jane", partner: "Roe, Sam", section: "T3/4", cultureNumber: "1" },
    incident: { scenario, sampleSource: "Water trailer spigot", location: "", sampleId: "" },
    gram: gramStain,
    morphology: { endospore: null, acidFast: null, capsule: null, colony: { size: "3 mm", shape: "circular" } },
    finalId: { confidence: "high", notes: words(40), confirmed: true },
    org: organisms.find((o) => o.id === "klebsiella-aerogenes"),
    customOrgName: null,
    testResults: results,
    testPhotos: {},
    report,
    onRecord: resultsOnRecord({ gramStain, testResults: results }),
    memo,
  });

  it("keeps a memo of ordinary length on one page", async () => {
    const memo = { recipient: "Exercise Commander", bottomLine: words(40), evidence: words(60), risk: words(80), recommendation: words(80), limits: words(40), aiUse: "None" };
    const built = await buildMemoPdf(data(memo));
    expect(built.pages).toBe(1);
    expect(built.fontSize).toBeGreaterThanOrEqual(11);
    const text = JSON.stringify(built.doc.internal.pages);
    expect(text).toContain("BOTTOM LINE");
    expect(text).toContain("EXERCISE COMMANDER");
    expect(text).toContain("Jane Doe and Sam Roe");
    expect(text).toContain("Microbiology Lab");
    expect(text).not.toContain("Operational Microbiology");
    expect(text).not.toContain("threat profile");
    // an empty memo still builds
    expect((await buildMemoPdf(data({}))).pages).toBe(1);
  });

  it("shrinks the type before it lets a memo run over, and says when it still does", async () => {
    const long = await buildMemoPdf(data({ bottomLine: words(60), evidence: words(110), risk: words(130), recommendation: words(130), limits: words(70), aiUse: "None" }));
    expect(long.pages).toBe(1);
    expect(long.fontSize).toBeLessThan(12);
    const tooLong = await buildMemoPdf(data({ bottomLine: words(200), evidence: words(300), risk: words(400), recommendation: words(400), limits: words(200) }));
    expect(tooLong.pages).toBeGreaterThan(1);
    expect(tooLong.fontSize).toBe(10);
  });

  it("builds the data sheet with the plan and the pool on it", async () => {
    const { doc, filename } = await buildDataSheetPdf(data({}));
    const text = JSON.stringify(doc.internal.pages);
    expect(filename).toMatch(/^MicroID_DataSheet_Doe_Jane_\d{4}-\d{2}-\d{2}\.pdf$/);
    for (const s of ["Test Plan and Results", "Why this test", "Separates Alcaligenes", "Earlier read: unclear", "Written late [written Apr 28, after the", "Unknown Pool", "H2S, blackening", "Doe, Jane and Roe, Sam", "Microbiology Lab"]) {
      expect(text, s).toContain(s);
    }
  });
});

describe("handing a file to the device", () => {
  const blob = new Blob(["{}"], { type: "application/json" });
  const stubPhone = (share) => {
    vi.stubGlobal("navigator", { maxTouchPoints: 5, canShare: () => true, share });
  };
  afterEach(() => vi.unstubAllGlobals());

  it("shares the file alone on a phone, so Save to Files saves one item", async () => {
    const share = vi.fn(async () => {});
    stubPhone(share);
    expect(await deliverFile(blob, "MicroID_Doe_2027-04-20.json", "application/json")).toBe("shared");
    expect(share).toHaveBeenCalledTimes(1);
    const payload = share.mock.calls[0][0];
    expect(Object.keys(payload)).toEqual(["files"]);
    expect(payload.files).toHaveLength(1);
    expect(payload.files[0].name).toBe("MicroID_Doe_2027-04-20.json");
  });

  it("reports a cancelled share sheet instead of falling back to a download", async () => {
    stubPhone(async () => { throw Object.assign(new Error("cancelled"), { name: "AbortError" }); });
    expect(await deliverFile(blob, "x.json", "application/json")).toBe("cancelled");
  });

  it("stamps file names with the local date", () => {
    expect(localDateStamp(new Date(2027, 3, 5, 23, 30))).toBe("2027-04-05");
  });
});
