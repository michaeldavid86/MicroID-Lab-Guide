// MicroID Lab Guide — Investigation Session Store
// Bio 431: Microbiology Lab | USAFA

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { runElimination, runSanityCheck, isDefiniteResult } from "../utils/decisionEngine";
import { getPoolIds, nextTestRanking } from "../utils/courseConfig";
import { getFlowchartId } from "../data/flowcharts";
import { organisms } from "../data/organisms";
import { useAppStore } from "./useAppStore";
import { putPhoto, deletePhoto, clearPhotos, getAllPhotos } from "../utils/photoDB";
import { deliverFile, localDateStamp } from "../utils/deliverFile";

const generateId = () => Math.random().toString(36).slice(2, 10).toUpperCase();

// Recompute the decision-engine derived state from the current observations.
// Centralizes the elimination + ranking so every setter stays consistent.
function recomputeDerived(gramStain, testResults, observations, flowchartSectionId) {
  const { candidateIds, eliminatedEntries } = runElimination(
    gramStain.reaction,
    gramStain.shape,
    testResults,
    observations
  );
  const app = useAppStore.getState();
  // A test read as "unclear" has to be repeated, so it stays on the list.
  const tested = Object.entries(testResults)
    .filter(([, entry]) => isDefiniteResult(entry?.result))
    .map(([id]) => id);
  if (observations.endospore) tested.push("endosporeStain");
  if (observations.acidFast) tested.push("acidFastStain");
  if (observations.capsule) tested.push("capsuleStain");
  // Rank the next tests against the course's unknown pool while two or more
  // pool organisms remain (those are the ones the student must tell apart),
  // otherwise against every remaining candidate. Against the pool, the
  // flowchart's next branch leads the list.
  const { rankings: testRankings, scope: rankingScope } = nextTestRanking(candidateIds, {
    poolIds: getPoolIds(app.poolOverride),
    prefer: rankPreference(),
    testedIds: tested,
    sectionId: flowchartSectionId,
    disabledIds: app.disabledTests || [],
    flowState: {
      testResults,
      endosporeResult: observations.endospore,
      acidFastResult: observations.acidFast,
      gramStain,
    },
  });
  return { candidateIds, eliminatedEntries, testRankings, rankingScope };
}

// The student's choice on the testing screen: rank against the pool or the
// whole database. Read from the store, which exists by the time this is called.
const rankPreference = () => (useSessionStore.getState().rankAgainst === "all" ? "all" : "pool");

// ─── Memo ─────────────────────────────────────────────────────────
// The five parts the project guide asks for, plus who it is to and the
// statement of AI use.
const MEMO_DEFAULT = {
  recipient: "",
  bottomLine: "",
  evidence: "",
  risk: "",
  recommendation: "",
  limits: "",
  aiUse: "",
};

// Accepts a memo in any shape the app has ever saved. Sessions and backups
// from before Spring 2027 had two boxes; their text moves to Risk and
// Recommendation so nothing a student wrote is lost.
export function normalizeMemo(raw) {
  const memo = { ...MEMO_DEFAULT };
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return memo;
  for (const key of Object.keys(MEMO_DEFAULT)) if (typeof raw[key] === "string") memo[key] = raw[key];
  if (!memo.risk && typeof raw.operationalThreatAssessment === "string") memo.risk = raw.operationalThreatAssessment;
  if (!memo.recommendation && typeof raw.recommendedCountermeasures === "string") memo.recommendation = raw.recommendedCountermeasures;
  if (!memo.limits && typeof raw.additionalNotes === "string") memo.limits = raw.additionalNotes;
  return memo;
}

const text = (v) => (typeof v === "string" ? v : "");

// One recorded read of a test. `history` holds earlier reads of the same test
// (an unclear result that was repeated, or a result that was corrected).
function cleanTestEntry(entry) {
  if (!isPlainObject(entry) || entry.result === undefined || entry.result === null) return null;
  const clean = { result: entry.result, notes: text(entry.notes) };
  if (typeof entry.recordedAt === "string") clean.recordedAt = entry.recordedAt;
  if (Array.isArray(entry.history)) {
    const history = entry.history
      .filter((h) => isPlainObject(h) && h.result !== undefined && h.result !== null)
      .map((h) => ({ result: h.result, notes: text(h.notes), ...(typeof h.recordedAt === "string" && { recordedAt: h.recordedAt }) }))
      .slice(-20);
    if (history.length) clean.history = history;
  }
  return clean;
}

function cleanTestPlan(plan) {
  if (!isPlainObject(plan)) return {};
  const clean = {};
  for (const [testId, item] of Object.entries(plan)) {
    if (!isPlainObject(item) || typeof item.reason !== "string") continue;
    clean[testId] = {
      reason: item.reason,
      ...(typeof item.plannedAt === "string" && { plannedAt: item.plannedAt }),
      ...(typeof item.updatedAt === "string" && { updatedAt: item.updatedAt }),
    };
  }
  return clean;
}

// Organism ids that were renamed/merged. Old sessions and backups that still
// reference a retired id are mapped to its replacement.
const ORGANISM_ALIASES = { "enterobacter-aerogenes": "klebsiella-aerogenes" };
const resolveOrganismId = (id) => ORGANISM_ALIASES[id] || id;

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Build a safe state patch from an untrusted backup file: only known session
// keys are accepted, each must have the same basic type as its default, and
// nested objects are merged over defaults so missing fields can't crash the UI.
function sanitizeSnapshot(snapshot) {
  const clean = {};
  for (const key of Object.keys(initialState)) {
    if (key === "photoError" || !(key in snapshot)) continue;
    const def = initialState[key];
    const val = snapshot[key];
    if (key === "testResults") {
      if (!isPlainObject(val)) continue;
      clean.testResults = Object.fromEntries(
        Object.entries(val).map(([id, e]) => [id, cleanTestEntry(e)]).filter(([, e]) => e)
      );
    } else if (key === "testPlan") {
      clean.testPlan = cleanTestPlan(val);
    } else if (key === "memo") {
      clean.memo = normalizeMemo(val);
    } else if (key === "testPhotos") {
      if (!isPlainObject(val)) continue;
      clean.testPhotos = Object.fromEntries(
        Object.entries(val).filter(
          ([, p]) => isPlainObject(p) && typeof p.dataUrl === "string" && p.dataUrl.startsWith("data:image/")
        )
      );
    } else if (Array.isArray(def)) {
      if (Array.isArray(val)) clean[key] = val;
    } else if (isPlainObject(def)) {
      if (isPlainObject(val)) {
        const merged = { ...def };
        for (const k of Object.keys(def)) {
          if (!(k in val)) continue;
          const d = def[k];
          const v = val[k];
          // nullable fields accept null or text; everything else must match the default's type
          if (d === null ? v === null || typeof v === "string" : typeof v === typeof d) merged[k] = v;
        }
        clean[key] = merged;
      }
    } else if (def === null) {
      // nullable fields: accept null or a primitive/object as stored by the app
      if (val === null || typeof val === "string" || (key === "sanityCheckResults" && isPlainObject(val))) clean[key] = val;
    } else if (typeof val === typeof def) {
      clean[key] = val;
    }
  }
  if (![1, 2, 3, 4].includes(clean.currentPhase)) delete clean.currentPhase;
  if (clean.proposedOrganismId) {
    const id = resolveOrganismId(clean.proposedOrganismId);
    clean.proposedOrganismId = organisms.some((o) => o.id === id) ? id : null;
  }
  return clean;
}

const initialState = {
  sessionId: generateId(),
  createdAt: new Date().toISOString(),
  lastModifiedAt: new Date().toISOString(),
  isComplete: false,

  // Cadet info (the unknown project is done in pairs)
  cadetName: "",
  partnerName: "",
  labSection: "",
  cultureNumber: "",

  // Incident report
  incident: {
    scenario: "",
    sampleSource: "",
    location: "",
    dateReported: "",
    sampleId: "",
    notes: "",
  },

  // Phase tracking (1–4)
  currentPhase: 1,
  phaseCompleted: { 1: false, 2: false, 3: false, 4: false },

  // Phase 1 — Initial observations
  gramStain: {
    reaction: null,     // "positive" | "negative"
    shape: null,        // "coccus" | "rod" | "coccobacillus"
    arrangement: null,  // "clusters" | "chains" | "pairs" | "singles" | "tetrads" | "palisades"
    notes: "",
  },
  endosporeResult: null,   // "positive" | "negative" | null
  acidFastResult: null,
  capsuleResult: null,
  colonyMorphology: {
    size: "",
    shape: "",
    margin: "",
    elevation: "",
    pigment: "",
    opacity: "",
    surfaceTexture: "",
    growthMedium: "",
    growthTemp: "",
    notes: "",
  },

  // Phase 2 — Flowchart routing
  flowchartSectionId: null, // e.g., "gramPositiveCoccus"

  // Phase 3 — Biochemical testing
  // testResults: { [testId]: { result, recordedAt, notes, history? } }
  //   result  — the current read; "unclear" when it could not be read
  //   history — earlier reads of the same test, oldest first
  testResults: {},
  // testPlan: { [testId]: { reason, plannedAt, updatedAt } } — why each test
  // was chosen, written before it is run
  testPlan: {},

  // Lab photos — { [photoKey]: { dataUrl, caption, testName, recordedResult, uploadedAt } }
  // photoKey = testId, or "gramStain", "endosporeStain", etc.
  // Stored in IndexedDB (not localStorage) — see hydratePhotos / photoDB.js.
  testPhotos: {},
  photoError: null, // set when a photo fails to persist to device storage

  // Decision engine state (derived, cached)
  candidateIds: organisms.map((o) => o.id), // All organisms initially
  eliminatedEntries: [], // [{ organismId, name, eliminatedBy, expected, observed }]
  testRankings: [], // [{ testId, testName, discriminationValue, label, flowchartStep? }]
  rankingScope: "all", // "pool" while the ranking splits the course's unknown pool
  rankAgainst: "pool", // the student's choice: "pool" or "all" (the full database)

  // Phase 4 — Final ID
  proposedOrganismId: null,
  customOrganismName: null, // For write-in IDs not in the database
  sanityCheckResults: null,
  identificationConfirmed: false,
  identificationConfidence: null, // "high" | "medium" | "low"
  identificationNotes: "",

  // Risk assessment memo data
  memo: { ...MEMO_DEFAULT },
};

export const useSessionStore = create(
  persist(
    (set, get) => ({
      ...initialState,

      // ─── Cadet Info ───────────────────────────────────────────
      setCadetInfo: (info) =>
        set({ ...info, lastModifiedAt: new Date().toISOString() }),

      // ─── Incident Report ──────────────────────────────────────
      setIncident: (data) =>
        set((state) => ({
          incident: { ...state.incident, ...data },
          lastModifiedAt: new Date().toISOString(),
        })),

      // ─── Colony Morphology ────────────────────────────────────
      setColonyMorphology: (data) =>
        set((state) => ({
          colonyMorphology: { ...state.colonyMorphology, ...data },
          lastModifiedAt: new Date().toISOString(),
        })),

      // ─── Phase 1: Gram Stain ──────────────────────────────────
      setGramStain: (data) =>
        set((state) => {
          const newGram = { ...state.gramStain, ...data };
          const sectionId = getFlowchartId(newGram.reaction, newGram.shape);
          const observations = {
            endospore: state.endosporeResult,
            acidFast: state.acidFastResult,
            capsule: state.capsuleResult,
          };
          const derived = recomputeDerived(newGram, state.testResults, observations, sectionId);
          return {
            gramStain: newGram,
            flowchartSectionId: sectionId,
            ...derived,
            lastModifiedAt: new Date().toISOString(),
          };
        }),

      setEndosporeResult: (result) =>
        set((state) => {
          const observations = { endospore: result, acidFast: state.acidFastResult, capsule: state.capsuleResult };
          const derived = recomputeDerived(state.gramStain, state.testResults, observations, state.flowchartSectionId);
          return { endosporeResult: result, ...derived, lastModifiedAt: new Date().toISOString() };
        }),
      setAcidFastResult: (result) =>
        set((state) => {
          const observations = { endospore: state.endosporeResult, acidFast: result, capsule: state.capsuleResult };
          const derived = recomputeDerived(state.gramStain, state.testResults, observations, state.flowchartSectionId);
          return { acidFastResult: result, ...derived, lastModifiedAt: new Date().toISOString() };
        }),
      setCapsuleResult: (result) =>
        set((state) => {
          const observations = { endospore: state.endosporeResult, acidFast: state.acidFastResult, capsule: result };
          const derived = recomputeDerived(state.gramStain, state.testResults, observations, state.flowchartSectionId);
          return { capsuleResult: result, ...derived, lastModifiedAt: new Date().toISOString() };
        }),

      // Mark Phase 1 complete and advance
      completePhase1: () =>
        set((state) => ({
          phaseCompleted: { ...state.phaseCompleted, 1: true },
          currentPhase: Math.max(state.currentPhase, 2),
          lastModifiedAt: new Date().toISOString(),
        })),

      // ─── Phase 2: Flowchart routing ───────────────────────────
      setFlowchartSection: (sectionId) =>
        set((state) => ({
          flowchartSectionId: sectionId,
          phaseCompleted: { ...state.phaseCompleted, 2: true },
          currentPhase: Math.max(state.currentPhase, 3),
          lastModifiedAt: new Date().toISOString(),
        })),

      // ─── Phase 3: Record Test Result ──────────────────────────
      // Recording a test that already has a result keeps the earlier read in
      // `history`, so a repeat (or a correction) shows on the data sheet.
      recordTestResult: (testId, result, notes = "") => {
        set((state) => {
          const prev = state.testResults[testId];
          const entry = { result, notes, recordedAt: new Date().toISOString() };
          if (prev) {
            const same = JSON.stringify(prev.result) === JSON.stringify(result) && (prev.notes || "") === (notes || "");
            const earlier = same
              ? prev.history || []
              : [...(prev.history || []), { result: prev.result, notes: prev.notes || "", recordedAt: prev.recordedAt }].slice(-20);
            if (earlier.length) entry.history = earlier;
            if (same && prev.recordedAt) entry.recordedAt = prev.recordedAt;
          }
          const newResults = { ...state.testResults, [testId]: entry };
          const observations = {
            endospore: state.endosporeResult,
            acidFast: state.acidFastResult,
            capsule: state.capsuleResult,
          };
          const derived = recomputeDerived(state.gramStain, newResults, observations, state.flowchartSectionId);
          return {
            testResults: newResults,
            ...derived,
            lastModifiedAt: new Date().toISOString(),
          };
        });
      },

      // Update notes on an existing test result
      updateTestNotes: (testId, notes) =>
        set((state) => ({
          testResults: {
            ...state.testResults,
            [testId]: { ...state.testResults[testId], notes },
          },
          lastModifiedAt: new Date().toISOString(),
        })),

      // Rank the next tests against the unknown pool or the full database
      setRankAgainst: (choice) => {
        set({ rankAgainst: choice === "all" ? "all" : "pool" });
        get().recompute();
      },

      // ─── Test plan: the reason for a test, written before it is run ──
      setTestPlan: (testId, reason) =>
        set((state) => {
          const now = new Date().toISOString();
          const prev = state.testPlan[testId];
          return {
            testPlan: {
              ...state.testPlan,
              [testId]: { reason, plannedAt: prev?.plannedAt || now, updatedAt: now },
            },
            lastModifiedAt: now,
          };
        }),

      removeTestPlan: (testId) =>
        set((state) => {
          const { [testId]: _, ...rest } = state.testPlan;
          return { testPlan: rest, lastModifiedAt: new Date().toISOString() };
        }),

      // Remove a test result (undo)
      removeTestResult: (testId) => {
        set((state) => {
          const newResults = { ...state.testResults };
          delete newResults[testId];

          const observations = {
            endospore: state.endosporeResult,
            acidFast: state.acidFastResult,
            capsule: state.capsuleResult,
          };
          const derived = recomputeDerived(state.gramStain, newResults, observations, state.flowchartSectionId);
          return {
            testResults: newResults,
            ...derived,
            lastModifiedAt: new Date().toISOString(),
          };
        });
      },

      // ─── Phase 4: Final ID ────────────────────────────────────
      setProposedOrganism: (organismId) =>
        set({
          proposedOrganismId: organismId,
          customOrganismName: null,
          sanityCheckResults: null,
          identificationConfirmed: false,
          lastModifiedAt: new Date().toISOString(),
        }),

      setCustomOrganism: (name) =>
        set({
          proposedOrganismId: null,
          customOrganismName: name || null,
          sanityCheckResults: null,
          identificationConfirmed: false,
          lastModifiedAt: new Date().toISOString(),
        }),

      runSanityCheck: () => {
        const state = get();
        if (!state.proposedOrganismId) return;
        const results = runSanityCheck(
          state.proposedOrganismId,
          state.gramStain.reaction,
          state.gramStain.shape,
          state.testResults,
          {
            endospore: state.endosporeResult,
            acidFast: state.acidFastResult,
            capsule: state.capsuleResult,
          }
        );
        set({ sanityCheckResults: results, lastModifiedAt: new Date().toISOString() });
      },

      confirmIdentification: (confidence, notes) =>
        set({
          identificationConfirmed: true,
          identificationConfidence: confidence,
          identificationNotes: notes || "",
          isComplete: true,
          phaseCompleted: { 1: true, 2: true, 3: true, 4: true },
          currentPhase: 4,
          lastModifiedAt: new Date().toISOString(),
        }),

      // ─── Lab Photos (persisted in IndexedDB) ─────────────────
      // photoKey = testId or a stain key like "gramStain"
      uploadTestPhoto: (photoKey, dataUrl, caption, testName, recordedResult) => {
        const record = { dataUrl, caption, testName, recordedResult, uploadedAt: new Date().toISOString() };
        // Update in-memory state immediately so the photo renders right away…
        set((state) => ({
          testPhotos: { ...state.testPhotos, [photoKey]: record },
          photoError: null,
          lastModifiedAt: new Date().toISOString(),
        }));
        // …then persist to IndexedDB. Surface a warning if the device rejects it.
        putPhoto(photoKey, record).catch((err) => {
          console.error("Photo save failed:", err);
          set({ photoError: "A photo may not have been saved to this device. Download a backup file to be safe." });
        });
      },

      updatePhotoCaption: (photoKey, caption) =>
        set((state) => {
          const existing = state.testPhotos[photoKey];
          if (!existing) return {};
          const updated = { ...existing, caption };
          putPhoto(photoKey, updated).catch((err) => {
            console.error("Caption save failed:", err);
            set({ photoError: "A photo caption may not have been saved to this device. Download a backup to be safe." });
          });
          return {
            testPhotos: { ...state.testPhotos, [photoKey]: updated },
            lastModifiedAt: new Date().toISOString(),
          };
        }),

      removeTestPhoto: (photoKey) => {
        set((state) => {
          const { [photoKey]: _, ...rest } = state.testPhotos;
          return { testPhotos: rest, lastModifiedAt: new Date().toISOString() };
        });
        deletePhoto(photoKey).catch((err) => console.error("Photo delete failed:", err));
      },

      // Load photos from IndexedDB into state, migrating any legacy photos that
      // were previously kept in the localStorage session blob.
      hydratePhotos: async () => {
        try {
          const idbPhotos = await getAllPhotos();
          const statePhotos = get().testPhotos || {};
          const migrations = [];
          for (const [key, rec] of Object.entries(statePhotos)) {
            if (!idbPhotos[key]) migrations.push(putPhoto(key, rec).catch(() => {}));
          }
          if (migrations.length) await Promise.allSettled(migrations);
          set({ testPhotos: { ...statePhotos, ...idbPhotos } });
        } catch (err) {
          console.error("Photo hydrate failed:", err);
        }
      },

      // ─── Memo ─────────────────────────────────────────────────
      setMemo: (data) =>
        set((state) => ({
          memo: { ...state.memo, ...data },
          lastModifiedAt: new Date().toISOString(),
        })),

      // ─── Phase navigation ─────────────────────────────────────
      setCurrentPhase: (phase) =>
        set((state) => {
          // Only allow navigating to completed phases or current+1
          if (phase <= state.currentPhase || state.phaseCompleted[phase - 1]) {
            return { currentPhase: phase };
          }
          return {};
        }),

      // ─── Session management ───────────────────────────────────
      resetSession: () => {
        clearPhotos().catch((err) => console.error("Photo clear failed:", err));
        set({
          ...initialState,
          sessionId: generateId(),
          createdAt: new Date().toISOString(),
          lastModifiedAt: new Date().toISOString(),
          candidateIds: organisms.map((o) => o.id),
        });
      },

      loadSession: (snapshot) => {
        const clean = sanitizeSnapshot(snapshot);
        // Start from a blank session so nothing from the previous one leaks through.
        set({ ...initialState, ...clean, photoError: null });
        // Cached derived arrays in the backup may be stale (e.g. organism DB
        // changed between app versions) — recompute from the restored observations.
        const s = get();
        set(recomputeDerived(
          s.gramStain,
          s.testResults,
          { endospore: s.endosporeResult, acidFast: s.acidFastResult, capsule: s.capsuleResult },
          s.flowchartSectionId
        ));
        // Mirror restored photos into IndexedDB. Don't gate the write on a
        // successful clear (a failed clear must not resurrect old photos or drop new ones).
        const photos = clean.testPhotos || {};
        clearPhotos()
          .catch(() => {})
          .then(() => Promise.allSettled(Object.entries(photos).map(([k, r]) => putPhoto(k, r))))
          .then((results) => {
            if (results && results.some((r) => r.status === "rejected")) {
              set({ photoError: "Some restored photos may not have saved to this device. Keep your backup file." });
            }
          });
      },

      // Recompute derived engine state from current observations (used on app
      // mount to correct any stale persisted candidate/elimination arrays).
      recompute: () =>
        set((state) => ({
          ...recomputeDerived(
            state.gramStain,
            state.testResults,
            { endospore: state.endosporeResult, acidFast: state.acidFastResult, capsule: state.capsuleResult },
            state.flowchartSectionId
          ),
          proposedOrganismId: state.proposedOrganismId ? resolveOrganismId(state.proposedOrganismId) : null,
        })),

      // Returns a complete snapshot of all session data for backup/restore
      getSnapshot: () => {
        const s = get();
        return {
          _microidBackup: true,
          _version: 2,
          sessionId: s.sessionId,
          createdAt: s.createdAt,
          lastModifiedAt: s.lastModifiedAt,
          isComplete: s.isComplete,
          // Cadet info
          cadetName: s.cadetName,
          partnerName: s.partnerName,
          labSection: s.labSection,
          cultureNumber: s.cultureNumber,
          // Incident
          incident: s.incident,
          // Phase tracking
          currentPhase: s.currentPhase,
          phaseCompleted: s.phaseCompleted,
          // Phase 1 observations
          gramStain: s.gramStain,
          endosporeResult: s.endosporeResult,
          acidFastResult: s.acidFastResult,
          capsuleResult: s.capsuleResult,
          colonyMorphology: s.colonyMorphology,
          // Phase 2
          flowchartSectionId: s.flowchartSectionId,
          // Phase 3
          testResults: s.testResults,
          testPlan: s.testPlan,
          testPhotos: s.testPhotos,
          // Decision engine state
          candidateIds: s.candidateIds,
          eliminatedEntries: s.eliminatedEntries,
          testRankings: s.testRankings,
          // Phase 4
          proposedOrganismId: s.proposedOrganismId,
          customOrganismName: s.customOrganismName,
          sanityCheckResults: s.sanityCheckResults,
          identificationConfirmed: s.identificationConfirmed,
          identificationConfidence: s.identificationConfidence,
          identificationNotes: s.identificationNotes,
          // Memo
          memo: s.memo,
        };
      },

      // Save the full session as a JSON backup file. On a phone this opens the
      // share sheet (Save to Files, Mail); elsewhere it downloads.
      // Resolves to "shared" | "downloaded" | "cancelled".
      saveBackupFile: () => {
        const snapshot = get().getSnapshot();
        const json = JSON.stringify(snapshot, null, 2);
        const blob = new Blob([json], { type: "application/json" });
        const cadetSlug = (snapshot.cadetName || "unknown").replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "") || "unknown";
        return deliverFile(blob, `MicroID_${cadetSlug}_${localDateStamp()}.json`, "application/json");
      },
    }),
    {
      name: "microid-session",
      // Saved sessions are merged over the defaults one level deep, so a
      // session saved by an older version still gets every field the screens
      // expect (the memo's new boxes, the test plan).
      merge: (persisted, current) => {
        const saved = isPlainObject(persisted) ? persisted : {};
        return {
          ...current,
          ...saved,
          memo: normalizeMemo(saved.memo),
          testPlan: cleanTestPlan(saved.testPlan),
        };
      },
      // Photos live in IndexedDB (see photoDB.js), and photoError is transient —
      // keep both out of the localStorage blob so it never approaches quota.
      partialize: (state) => {
        const { testPhotos, photoError, ...rest } = state;
        return rest;
      },
    }
  )
);
