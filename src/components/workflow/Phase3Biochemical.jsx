import { useState, useRef, useMemo } from "react";
import { useSessionStore } from "../../stores/useSessionStore";
import { useAppStore } from "../../stores/useAppStore";
import { organisms as allOrganisms } from "../../data/organisms";
import { tests } from "../../data/tests";
import { compressImage } from "../../utils/photoUtils";
import { UNCLEAR, isDefiniteResult, sectionTests } from "../../utils/decisionEngine";
import { splitCandidates } from "../../utils/courseConfig";
import { buildReport, formatResult, shortDate } from "../../utils/report";
import Card from "../shared/Card";
import Badge from "../shared/Badge";
import InterpretationModal from "./InterpretationModal";
import FlowchartTree from "./FlowchartTree";
import { flowchartSections } from "../../data/flowcharts";
import { usePoolIds } from "../../utils/usePool";
import {
  FlaskConical, ChevronRight, ChevronDown, CheckCircle2, CircleDot, HelpCircle,
  XCircle, Info, Lightbulb, BookOpen, Camera, Trash2, Loader2, GitBranch, ClipboardList
} from "lucide-react";

// Discrimination badge. A test that every remaining candidate would pass
// separates nothing, and the project rubric takes points off for running one.
function DiscBadge({ label }) {
  if (!label) return null;
  const cfg = {
    high: { variant: "high", icon: "⬆", text: "High discrimination" },
    medium: { variant: "medium", icon: "→", text: "Medium discrimination" },
    low: { variant: "low", icon: "↓", text: "Low discrimination" },
    none: { variant: "low", icon: "✕", text: "No discrimination" },
  };
  const c = cfg[label] || cfg.low;
  return <Badge variant={c.variant}>{c.icon} {c.text}</Badge>;
}

// Result button row
function ResultSelector({ options, value, onChange }) {
  // Options can be string[] or [{value, label}]
  const normalized = options.map((o) =>
    typeof o === "string" ? { value: o, label: o } : o
  );
  return (
    <div className="flex flex-wrap gap-2">
      {normalized.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value === value ? null : opt.value)}
          className={`px-3 py-1.5 rounded-lg border-2 text-sm font-medium transition-all capitalize ${
            value === opt.value
              ? opt.value === "positive" || opt.value === "acid" || opt.value === "acid and gas" || opt.value === "sensitive"
                ? "bg-green-100 border-green-500 text-green-800 dark:bg-green-900 dark:border-green-500 dark:text-green-200"
                : opt.value === "negative" || opt.value === "resistant"
                ? "bg-red-100 border-red-500 text-red-800 dark:bg-red-900 dark:border-red-500 dark:text-red-200"
                : "bg-usafa-blue border-usafa-blue text-white"
              : "bg-white dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:border-usafa-blue"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// KIA compound result entry
function KIAEntry({ value, onChange }) {
  const current = value && typeof value === "object" ? value : {};
  const update = (field, val) => onChange({ ...current, [field]: val });

  return (
    <div className="space-y-3 border-l-2 border-usafa-blue pl-3">
      <div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Slant color</p>
        <ResultSelector
          options={["acid", "alkaline"]}
          value={current.slant}
          onChange={(v) => update("slant", v)}
        />
      </div>
      <div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Butt color</p>
        <ResultSelector
          options={["acid", "alkaline"]}
          value={current.butt}
          onChange={(v) => update("butt", v)}
        />
      </div>
      <div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Gas production</p>
        <ResultSelector
          options={["positive", "negative"]}
          value={current.gas}
          onChange={(v) => update("gas", v)}
        />
      </div>
      <div>
        <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">H₂S production</p>
        <ResultSelector
          options={["positive", "negative"]}
          value={current.h2s}
          onChange={(v) => update("h2s", v)}
        />
      </div>
    </div>
  );
}

// ─── Photo upload sub-component ───────────────────────────────────────────────
function TestPhotoUpload({ testId, testName, recordedResult }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const photo = useSessionStore((s) => s.testPhotos?.[testId]);
  const uploadTestPhoto = useSessionStore((s) => s.uploadTestPhoto);
  const removeTestPhoto = useSessionStore((s) => s.removeTestPhoto);
  const updatePhotoCaption = useSessionStore((s) => s.updatePhotoCaption);
  const [editingCaption, setEditingCaption] = useState(false);
  const [captionDraft, setCaptionDraft] = useState(photo?.caption ?? "");

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const dataUrl = await compressImage(file);
      const defaultCaption = `${testName}${recordedResult ? ` — ${recordedResult}` : ""}`;
      uploadTestPhoto(testId, dataUrl, defaultCaption, testName, recordedResult);
      setCaptionDraft(defaultCaption);
    } catch (err) {
      useSessionStore.setState({ photoError: err?.message || "That photo could not be processed. Try a JPG/PNG or take a new photo." });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  if (!photo) {
    return (
      <div className="flex items-center gap-2">
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border-2 border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:border-usafa-blue hover:text-usafa-blue dark:hover:border-blue-500 dark:hover:text-blue-400 transition-colors"
        >
          {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
          {uploading ? "Uploading…" : "Add bench photo"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-700">
        <img src={photo.dataUrl} alt={photo.caption} className="w-full object-cover max-h-52" />
        <button
          type="button"
          onClick={() => removeTestPhoto(testId)}
          className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/50 hover:bg-red-600 text-white transition-colors"
          title="Remove photo"
          aria-label="Remove photo"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
      {/* Caption */}
      {editingCaption ? (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={captionDraft}
            onChange={(e) => setCaptionDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { updatePhotoCaption(testId, captionDraft); setEditingCaption(false); } if (e.key === "Escape") setEditingCaption(false); }}
            className="flex-1 text-xs rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1 focus:ring-2 focus:ring-usafa-blue outline-none"
            autoFocus
          />
          <button type="button" onClick={() => { updatePhotoCaption(testId, captionDraft); setEditingCaption(false); }} className="text-xs px-2 py-1 bg-usafa-blue text-white rounded-lg">Save</button>
        </div>
      ) : (
        <button type="button" onClick={() => { setCaptionDraft(photo.caption); setEditingCaption(true); }} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 italic text-left w-full truncate transition-colors">
          📷 {photo.caption || "Tap to add caption"}
        </button>
      )}
    </div>
  );
}


const resultText = (result, testId) => formatResult(result, testId);

// Single test card
function TestCard({ test, recorded, plan, stainValue, ranking, onRecord, onRemove, onNotes, onPlan, onUnplan }) {
  const [expanded, setExpanded] = useState(false);
  const [interpOpen, setInterpOpen] = useState(false);
  // Manual override state (shown after guided interpretation, or for tests without interp)
  const [manualResult, setManualResult] = useState(isDefiniteResult(recorded?.result) ? recorded.result : null);
  const [notes, setNotes] = useState(recorded?.notes ?? "");
  const [showManualOverride, setShowManualOverride] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [reasonDraft, setReasonDraft] = useState(plan?.reason ?? "");

  const hasInterpretation = !!test.interpretationQuestion;
  const isCompound = test.id === "kia";
  const hasEntry = recorded !== undefined;
  const isUnclear = hasEntry && recorded.result === UNCLEAR;
  const hasResult = hasEntry && !isUnclear; // a definite read
  const fromPhase1 = !hasEntry && !!stainValue; // a stain entered on the Observations screen
  const savedReason = plan?.reason ?? "";
  const reasonDirty = reasonDraft.trim() !== savedReason.trim();

  // Save the reason before anything else happens to this test, so a reason
  // typed just before the result is not lost.
  const flushReason = () => {
    if (reasonDraft.trim() && reasonDirty) onPlan(test.id, reasonDraft.trim());
  };

  // Called by InterpretationModal when cadet finishes the guided flow
  const handleInterpRecord = (derivedResult) => {
    flushReason();
    onRecord(test.id, derivedResult, isUnclear ? "" : recorded?.notes ?? "");
    setInterpOpen(false);
    setShowManualOverride(false);
  };

  // Called by manual override save button
  const handleManualSave = () => {
    if (manualResult === null) return;
    flushReason();
    onRecord(test.id, manualResult, notes);
    setShowManualOverride(false);
  };

  const handleUnclear = () => {
    flushReason();
    onRecord(test.id, UNCLEAR, notes);
    setShowManualOverride(false);
  };

  const cardTone = hasResult || fromPhase1
    ? "border-green-400 dark:border-green-600 bg-green-50 dark:bg-green-950/30"
    : isUnclear
    ? "border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-950/30"
    : plan
    ? "border-usafa-blue/50 dark:border-blue-600 bg-blue-50/60 dark:bg-blue-950/30"
    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800";

  return (
    <div className={`rounded-xl border-2 transition-colors ${cardTone}`}>

      {/* Header row */}
      <div
        className="flex items-center gap-3 p-3 cursor-pointer"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex-shrink-0">
          {hasResult || fromPhase1
            ? <CheckCircle2 className="w-5 h-5 text-green-500" />
            : isUnclear
            ? <HelpCircle className="w-5 h-5 text-amber-500" />
            : plan
            ? <CircleDot className="w-5 h-5 text-usafa-blue dark:text-blue-400" />
            : <div className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-slate-600" />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium text-sm text-slate-900 dark:text-slate-100">{test.name}</span>
            {ranking?.flowchartStep && !hasResult && !fromPhase1 && (
              <Badge variant="phase"><GitBranch className="w-3 h-3 mr-1" /> Next on the flowchart</Badge>
            )}
            {ranking && !hasResult && !fromPhase1 && <DiscBadge label={ranking.label} />}
            {hasInterpretation && !hasEntry && !fromPhase1 && (
              <span className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-full px-2 py-0.5">
                <BookOpen className="w-3 h-3" /> Guided
              </span>
            )}
          </div>
          {hasResult && (
            <p className="text-xs text-green-700 dark:text-green-300 mt-0.5">
              Result:{" "}
              <span className="font-medium capitalize">{resultText(recorded.result, test.id)}</span>
              {recorded.recordedAt && (
                <span className="ml-2 text-slate-400">
                  {new Date(recorded.recordedAt).toLocaleDateString()}
                </span>
              )}
            </p>
          )}
          {fromPhase1 && (
            <p className="text-xs text-green-700 dark:text-green-300 mt-0.5">
              Result: <span className="font-medium capitalize">{stainValue}</span>
              <span className="ml-2 text-slate-400">entered in Observations</span>
            </p>
          )}
          {isUnclear && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">Unclear — repeat this test</p>
          )}
          {!hasEntry && !fromPhase1 && plan && (
            <p className="text-xs text-usafa-blue dark:text-blue-300 mt-0.5 truncate">
              Planned{savedReason ? `: ${savedReason}` : ""}
            </p>
          )}
        </div>
        <ChevronDown className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="px-3 pb-3 space-y-3 border-t border-slate-100 dark:border-slate-700 pt-3">
          {/* Quick ref */}
          <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-700/50 rounded-lg px-2 py-1.5">
            🔬 {test.quickRef}
          </p>

          {/* ── THE REASON: written before the test is run ─────────── */}
          <div>
            <label htmlFor={`reason-${test.id}`} className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Why this test, now?
            </label>
            <textarea
              id={`reason-${test.id}`}
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
              onBlur={flushReason}
              rows={2}
              placeholder="What will this result tell you? Which candidates does it separate?"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-1.5 text-sm focus:ring-2 focus:ring-usafa-blue outline-none resize-y"
            />
            <div className="flex items-center gap-3 mt-1">
              <button
                type="button"
                onClick={flushReason}
                disabled={!reasonDraft.trim() || !reasonDirty}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-usafa-blue text-white disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-400 transition-colors"
              >
                {plan ? (reasonDirty ? "Save reason" : "Reason saved") : "Add to plan"}
              </button>
              {plan && !hasEntry && !fromPhase1 && (
                <button
                  type="button"
                  onClick={() => { onUnplan(test.id); setReasonDraft(""); }}
                  className="text-xs text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
                >
                  Remove from plan
                </button>
              )}
              {plan?.plannedAt && (
                <span className="text-xs text-slate-400 dark:text-slate-500">written {shortDate(plan.plannedAt)}</span>
              )}
            </div>
            {!plan && !hasEntry && !fromPhase1 && (
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
                Write the reason before you take the medium. It prints on your data sheet.
              </p>
            )}
          </div>

          {/* ── STAIN ENTERED ON THE OBSERVATIONS SCREEN ─────────────── */}
          {fromPhase1 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You recorded this stain as <span className="font-medium">{stainValue}</span> in Phase 1 (Observations).
              Change it there if you repeat it.
            </p>
          )}

          {/* ── UNCLEAR READ ────────────────────────────────────────── */}
          {isUnclear && !showManualOverride && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              Recorded as unclear{recorded.recordedAt ? ` on ${shortDate(recorded.recordedAt)}` : ""}. It rules nothing
              out. Repeat the test and compare it with the known positive and negative, then record the new
              result here. The unclear read stays on your data sheet.
            </div>
          )}

          {/* ── TESTS WITH GUIDED INTERPRETATION ─────────────────────── */}
          {!fromPhase1 && hasInterpretation && !hasResult && !showManualOverride && (
            <div className="space-y-2">
              {!isUnclear && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  This test requires guided interpretation — walk through your observations step by step.
                </p>
              )}
              <button
                type="button"
                onClick={() => setInterpOpen(true)}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-usafa-blue hover:bg-usafa-blue-light text-white rounded-lg text-sm font-medium transition-colors"
              >
                <BookOpen className="w-4 h-4" />
                {isUnclear ? "Interpret & Record the Repeat" : "Interpret & Record"}
              </button>
              <button
                type="button"
                onClick={() => setShowManualOverride(true)}
                className="w-full py-1.5 text-xs text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-400 transition-colors"
              >
                Skip guided mode → enter result manually
              </button>
              {!isUnclear && (
                <button
                  type="button"
                  onClick={handleUnclear}
                  className="w-full py-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                >
                  Can't read it? Record it as unclear and repeat the test
                </button>
              )}
            </div>
          )}

          {/* ── RECORDED RESULT + ACTIONS ─────────────────────────────── */}
          {hasEntry && !showManualOverride && (
            <div className="space-y-2">
              {/* Photo upload */}
              <TestPhotoUpload
                testId={test.id}
                testName={test.name}
                recordedResult={resultText(recorded?.result, test.id)}
              />

              {/* What you saw */}
              <input
                type="text"
                value={recorded.notes ?? ""}
                onChange={(e) => onNotes(test.id, e.target.value)}
                placeholder="Observation notes (what you saw)..."
                aria-label={`${test.name} observation notes`}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-1.5 text-xs focus:ring-2 focus:ring-usafa-blue outline-none"
              />

              {/* Earlier reads of this test */}
              {recorded.history?.length > 0 && (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <p className="font-medium">Earlier reads (kept on your data sheet):</p>
                  <ul className="mt-0.5 space-y-0.5">
                    {recorded.history.map((h, i) => (
                      <li key={i}>
                        <span className="capitalize">{resultText(h.result, test.id)}</span>
                        {h.recordedAt && <span className="text-slate-400"> · {shortDate(h.recordedAt)}</span>}
                        {h.notes && <span className="italic"> · {h.notes}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* First principle */}
              {hasResult && test.firstPrinciple && (
                <div className="flex items-start gap-2 p-2 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-lg">
                  <Lightbulb className="w-4 h-4 text-blue-500 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-blue-800 dark:text-blue-200">{test.firstPrinciple}</p>
                </div>
              )}
              {hasResult && (
                <div className="flex gap-2">
                  {hasInterpretation && (
                    <button
                      type="button"
                      onClick={() => setInterpOpen(true)}
                      className="flex-1 py-2 text-xs font-medium border-2 border-usafa-blue text-usafa-blue dark:text-blue-400 dark:border-blue-600 rounded-lg hover:bg-usafa-blue/5 transition-colors"
                    >
                      Record a Repeat
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setManualResult(recorded?.result ?? null);
                      setNotes(recorded?.notes ?? "");
                      setShowManualOverride(true);
                    }}
                    className="flex-1 py-2 text-xs font-medium border-2 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-400 rounded-lg hover:border-slate-400 transition-colors"
                  >
                    Manual Override
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ── MANUAL RESULT ENTRY (no interp & not yet read, or override) ── */}
          {!fromPhase1 && ((!hasInterpretation && !hasResult) || showManualOverride) && (
            <div className="space-y-3">
              {showManualOverride && hasResult && (
                <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg px-2 py-1.5">
                  ⚠ Manual override — use only if re-running the test or correcting a recording error. The earlier result stays on your data sheet.
                </p>
              )}

              {/* Result entry */}
              <div>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                  {isUnclear ? "Record the Repeat" : "Record Result"}
                </p>
                {isCompound
                  ? <KIAEntry value={manualResult} onChange={setManualResult} />
                  : <ResultSelector
                      options={Array.isArray(test.possibleResults) ? test.possibleResults : ["positive", "negative"]}
                      value={manualResult}
                      onChange={setManualResult}
                    />
                }
              </div>

              {/* Notes */}
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional observation notes..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-1.5 text-xs focus:ring-2 focus:ring-usafa-blue outline-none"
              />

              <div className="flex gap-2">
                {showManualOverride && (
                  <button
                    type="button"
                    onClick={() => setShowManualOverride(false)}
                    className="px-3 py-2 text-xs border-2 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-400 rounded-lg hover:border-slate-400 transition-colors"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleManualSave}
                  disabled={manualResult === null}
                  className="flex-1 py-2 bg-usafa-blue hover:bg-usafa-blue-light disabled:bg-slate-200 dark:disabled:bg-slate-700 text-white disabled:text-slate-400 rounded-lg text-sm font-medium transition-colors"
                >
                  {hasResult ? "Update Result" : "Record Result"}
                </button>
              </div>
              {!hasEntry && (
                <button
                  type="button"
                  onClick={handleUnclear}
                  className="w-full py-1 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline"
                >
                  Can't read it? Record it as unclear and repeat the test
                </button>
              )}
            </div>
          )}

            {/* Remove test result */}
            {hasEntry && !showManualOverride && (!confirmRemove ? (
              <button
                type="button"
                onClick={() => setConfirmRemove(true)}
                className="w-full py-1.5 text-xs text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
              >
                Remove this test
              </button>
            ) : (
              <div className="flex items-center gap-2 p-2 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 rounded-lg">
                <p className="flex-1 text-xs text-red-700 dark:text-red-300">Remove this result and its earlier reads? Candidates will be recalculated.</p>
                <button type="button" onClick={() => setConfirmRemove(false)} className="px-2 py-1 text-xs border border-slate-300 dark:border-slate-600 rounded-lg text-slate-600 dark:text-slate-400">Cancel</button>
                <button type="button" onClick={() => { onRemove(test.id); setConfirmRemove(false); setManualResult(null); setNotes(""); setExpanded(false); }} className="px-2 py-1 text-xs bg-red-600 text-white rounded-lg">Remove</button>
              </div>
            ))}
        </div>
      )}

      {/* Interpretation modal (rendered inside card but portal-like via fixed positioning) */}
      <InterpretationModal
        test={test}
        isOpen={interpOpen}
        onClose={() => setInterpOpen(false)}
        onRecord={handleInterpRecord}
      />
    </div>
  );
}

// The plan so far: each test chosen, why, and what came of it
function PlanPanel({ rows }) {
  const [open, setOpen] = useState(true);
  const missing = rows.filter((r) => !r.reason).length;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-800 text-left"
      >
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-usafa-blue dark:text-blue-400" />
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Your test plan ({rows.length})
          </span>
          {missing > 0 && <Badge variant="warning">{missing} without a reason</Badge>}
        </div>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-3 bg-white dark:bg-slate-800">
          {rows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nothing planned yet. Open a test below, write why you are choosing it, and tap Add to plan.
              A reason comes before a test, not after.
            </p>
          ) : (
            <ol className="space-y-1.5">
              {rows.map((r, i) => (
                <li key={r.testId} className="text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">{i + 1}. {r.name}</span>
                  <span className={`ml-1.5 rounded px-1.5 py-0.5 ${
                    r.status === "read" ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200"
                    : r.status === "unclear" ? "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200"
                    : "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200"}`}
                  >
                    {r.status === "read" ? r.result : r.status === "unclear" ? "unclear — repeat" : "planned"}
                  </span>
                  <span className="block text-slate-500 dark:text-slate-400">
                    {r.reason || <em className="text-amber-700 dark:text-amber-400">No reason recorded yet</em>}
                    {r.ruledOut.length > 0 && <span> → ruled out <em>{r.ruledOut.join(", ")}</em></span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

// Ruled out panel
// Human-readable names for the characteristics a composite test reports.
const KIA_PART_LABELS = {
  glucoseFermentation: "glucose fermentation (butt)",
  lactoseFermentation: "lactose fermentation (slant)",
  h2s: "H₂S production",
};
const CHARACTERISTIC_LABELS = {
  lactoseFermentation: "lactose fermentation",
  mannitolFermentation: "mannitol fermentation",
  oxygenRequirement: "oxygen requirement",
};

// Turn one elimination record into a plain-language explanation.
function explainElimination(e) {
  const testDef = tests.find((t) => t.id === e.eliminatedBy);
  const name = testDef?.name || e.eliminatedBy.replace(/^./, (c) => c.toUpperCase());
  const partLabel =
    e.characteristic && e.characteristic !== e.eliminatedBy
      ? (e.eliminatedBy === "kia" && KIA_PART_LABELS[e.characteristic]) || CHARACTERISTIC_LABELS[e.characteristic]
      : null;
  return {
    testName: name + (partLabel ? ` — ${partLabel}` : ""),
    sentence: `You recorded ${String(e.observed)}, but this organism is typically ${String(e.expected)}.`,
    principle: testDef?.firstPrinciple || null,
    removable: !!testDef && testDef.phase !== 1,
  };
}

function RuledOutPanel({ eliminatedEntries, poolIds, usesPool }) {
  const [expanded, setExpanded] = useState(false);
  const [openKey, setOpenKey] = useState(null);
  if (eliminatedEntries.length === 0) return null;
  // Pool organisms first: those are the ones the student has to account for
  const ordered = usesPool
    ? [...eliminatedEntries].sort((a, b) => Number(poolIds.has(b.organismId)) - Number(poolIds.has(a.organismId)))
    : eliminatedEntries;
  const inPool = usesPool ? eliminatedEntries.filter((e) => poolIds.has(e.organismId)).length : 0;
  return (
    <div className="rounded-xl border border-red-200 dark:border-red-800 overflow-hidden">
      <button
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between px-4 py-3 bg-red-50 dark:bg-red-950/30 text-left"
      >
        <div className="flex items-center gap-2">
          <XCircle className="w-4 h-4 text-red-500" />
          <span className="text-sm font-medium text-red-800 dark:text-red-200">
            Ruled Out by Tests ({usesPool ? `${inPool} in your pool, ${eliminatedEntries.length} in all` : eliminatedEntries.length}) — tap to see why
          </span>
        </div>
        <ChevronDown className={`w-4 h-4 text-red-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <div className="divide-y divide-red-100 dark:divide-red-900">
          {ordered.map((e) => {
            const key = `${e.organismId}-${e.eliminatedBy}`;
            const why = explainElimination(e);
            const open = openKey === key;
            return (
              <div key={key} className="px-4 py-2.5 bg-white dark:bg-slate-800">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300 italic">
                  {usesPool && poolIds.has(e.organismId) && <span className="not-italic">⭐ </span>}
                  {e.name}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Ruled out by <span className="font-semibold">{why.testName}</span>. {why.sentence}
                </p>
                {why.principle && (
                  <>
                    <button
                      type="button"
                      onClick={() => setOpenKey(open ? null : key)}
                      aria-expanded={open}
                      className="text-xs font-medium text-usafa-blue dark:text-blue-400 mt-1"
                    >
                      {open ? "Hide" : "Why does this test separate them?"}
                    </button>
                    {open && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 bg-slate-50 dark:bg-slate-700/50 rounded-lg p-2">
                        {why.principle}
                      </p>
                    )}
                  </>
                )}
                {why.removable && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    Doubt the result? Remove that test below and this organism returns to the candidate list.
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Collapsible flowchart with the student's path highlighted.
function FlowchartPanel({ sectionId, state, disabledTests }) {
  const [open, setOpen] = useState(false);
  const section = flowchartSections.find((s) => s.id === sectionId);
  if (!section) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-800 text-left"
      >
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-usafa-blue dark:text-blue-400" />
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Flowchart — {section.label}
          </span>
        </div>
        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 pt-1 bg-white dark:bg-slate-800">
          <FlowchartTree section={section} state={state} disabledTests={disabledTests} />
        </div>
      )}
    </div>
  );
}

// "⭐ name" chips for the organisms still possible
function CandidateChips({ orgs, star }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {orgs.map((org) => (
        <span
          key={org.id}
          className={`text-xs rounded-full px-2 py-0.5 font-medium border ${
            star
              ? "bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950 dark:border-amber-700 dark:text-amber-200"
              : "bg-slate-100 border-slate-300 text-slate-700 dark:bg-slate-700 dark:border-slate-600 dark:text-slate-300"
          }`}
        >
          {star && "⭐ "}<em>{org.name}</em>
        </span>
      ))}
    </div>
  );
}

export default function Phase3Biochemical() {
  const testResults = useSessionStore((s) => s.testResults);
  const testPlan = useSessionStore((s) => s.testPlan);
  const candidateIds = useSessionStore((s) => s.candidateIds);
  const eliminatedEntries = useSessionStore((s) => s.eliminatedEntries);
  const testRankings = useSessionStore((s) => s.testRankings);
  const rankingScope = useSessionStore((s) => s.rankingScope);
  const rankAgainst = useSessionStore((s) => s.rankAgainst);
  const setRankAgainst = useSessionStore((s) => s.setRankAgainst);
  const flowchartSectionId = useSessionStore((s) => s.flowchartSectionId);
  const recordTestResult = useSessionStore((s) => s.recordTestResult);
  const removeTestResult = useSessionStore((s) => s.removeTestResult);
  const updateTestNotes = useSessionStore((s) => s.updateTestNotes);
  const setTestPlan = useSessionStore((s) => s.setTestPlan);
  const removeTestPlan = useSessionStore((s) => s.removeTestPlan);
  const gramStain = useSessionStore((s) => s.gramStain);
  const endosporeResult = useSessionStore((s) => s.endosporeResult);
  const acidFastResult = useSessionStore((s) => s.acidFastResult);
  const capsuleResult = useSessionStore((s) => s.capsuleResult);

  // Hide tests the instructor marked as not stocked — unless a result or a
  // reason was already recorded, so nothing a student entered ever disappears.
  const disabledTests = useAppStore((s) => s.disabledTests) || [];
  const { mainTests, otherTests } = useMemo(() => {
    const { main, other } = sectionTests(flowchartSectionId, []);
    const keep = (id) => !disabledTests.includes(id) || testResults[id] || testPlan[id];
    const toDefs = (ids) => ids.filter(keep).map((id) => tests.find((t) => t.id === id)).filter(Boolean);
    return { mainTests: toDefs(main), otherTests: toDefs(other) };
  }, [flowchartSectionId, disabledTests, testResults, testPlan]);

  const poolIds = usePoolIds();
  const { inPool, other, usesPool } = useMemo(() => splitCandidates(candidateIds, [...poolIds]), [candidateIds, poolIds]);
  const poolOrgs = allOrganisms.filter((o) => inPool.includes(o.id));
  const otherOrgs = allOrganisms.filter((o) => other.includes(o.id));

  const flowState = useMemo(
    () => ({ testResults, endosporeResult, acidFastResult, gramStain }),
    [testResults, endosporeResult, acidFastResult, gramStain]
  );
  const report = useMemo(
    () => buildReport(
      { testResults, testPlan, eliminatedEntries, candidateIds, gramStain, endosporeResult, acidFastResult, capsuleResult },
      [...poolIds]
    ),
    [testResults, testPlan, eliminatedEntries, candidateIds, gramStain, endosporeResult, acidFastResult, capsuleResult, poolIds]
  );

  const rankingMap = Object.fromEntries(testRankings.map((r) => [r.testId, r]));
  const stainValues = { endosporeStain: endosporeResult, acidFastStain: acidFastResult, capsuleStain: capsuleResult };
  const testsRead =
    Object.values(testResults).filter((e) => isDefiniteResult(e?.result)).length +
    ["endosporeStain", "acidFastStain", "capsuleStain"].filter((id) => stainValues[id] && !testResults[id]).length;
  const unclearCount = Object.values(testResults).filter((e) => e?.result === UNCLEAR).length;

  // What the student should do next, judged against the pool when there is
  // one and the student has not chosen to work against the full database
  const poolMode = usesPool && rankAgainst !== "all";
  const focusCount = poolMode ? inPool.length : candidateIds.length;
  const oneLeft = focusCount === 1;
  const noneInPool = poolMode && inPool.length === 0 && testsRead > 0;
  const bestNext = testRankings.filter((r) => r.discriminationValue > 0).slice(0, 3);
  const leadTest = bestNext.find((r) => r.flowchartStep) || null;
  const showBestNext = bestNext.length > 0 && !(poolMode && inPool.length <= 1);

  const renderCard = (test) => (
    <TestCard
      key={test.id}
      test={test}
      recorded={testResults[test.id]}
      plan={testPlan[test.id]}
      stainValue={stainValues[test.id] || null}
      ranking={rankingMap[test.id]}
      onRecord={(id, result, notes) => recordTestResult(id, result, notes)}
      onRemove={(id) => removeTestResult(id)}
      onNotes={(id, notes) => updateTestNotes(id, notes)}
      onPlan={(id, reason) => setTestPlan(id, reason)}
      onUnplan={(id) => removeTestPlan(id)}
    />
  );

  return (
    <div className="space-y-4">
      {/* Status header */}
      <Card>
        <h2 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <FlaskConical className="w-5 h-5 text-usafa-blue" />
          Biochemical Testing
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {testsRead} test{testsRead !== 1 ? "s" : ""} read
          {unclearCount > 0 && ` · ${unclearCount} unclear`}
          {!usesPool && ` · ${candidateIds.length} candidates remaining`}
        </p>

        {usesPool ? (
          <div className="grid grid-cols-2 gap-2 mt-3">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3 py-2">
              <p className="text-2xl font-bold text-amber-800 dark:text-amber-200 leading-none">{inPool.length}</p>
              <p className="text-xs text-amber-800 dark:text-amber-200 mt-1">
                ⭐ in your unknown pool <span className="opacity-70">(of {poolIds.size})</span>
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600 px-3 py-2">
              <p className="text-2xl font-bold text-slate-700 dark:text-slate-200 leading-none">{candidateIds.length}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">candidates in the full database</p>
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <Badge variant={candidateIds.length <= 1 ? "positive" : candidateIds.length <= 3 ? "variable" : "info"}>
              {candidateIds.length === 1 ? "1 candidate — ready for final ID!" : `${candidateIds.length} candidates`}
            </Badge>
          </div>
        )}

        {/* Remaining candidates */}
        {usesPool && poolOrgs.length > 0 && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Still possible in your unknown pool</p>
            <CandidateChips orgs={poolOrgs} star />
          </div>
        )}
        {usesPool && otherOrgs.length > 0 && (
          <details className="mt-3">
            <summary className="text-xs text-slate-500 dark:text-slate-400 cursor-pointer">
              {otherOrgs.length} other organism{otherOrgs.length !== 1 ? "s" : ""} in the database also fit{otherOrgs.length === 1 ? "s" : ""}
            </summary>
            <div className="mt-2">
              <CandidateChips orgs={otherOrgs} />
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-1.5">
                These are not in this course's pool. They stay in the database so a contaminant can be recognized.
              </p>
            </div>
          </details>
        )}
        {!usesPool && candidateIds.length > 0 && candidateIds.length <= 8 && (
          <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-700">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Remaining Candidates</p>
            <CandidateChips orgs={allOrganisms.filter((o) => candidateIds.includes(o.id))} />
          </div>
        )}
      </Card>

      {/* What to do next */}
      {poolMode && oneLeft && (
        <div className="flex items-start gap-2 p-3 bg-green-50 dark:bg-green-950/50 border border-green-300 dark:border-green-700 rounded-xl text-sm text-green-800 dark:text-green-200">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            One organism in your unknown pool fits everything you have recorded. Run one test to confirm it,
            then go to Final Identification. More tests than that cost points.
          </span>
        </div>
      )}
      {noneInPool && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-xl text-sm text-amber-800 dark:text-amber-200">
          <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            No organism in the unknown pool fits these results. If this is your unknown, open Ruled Out,
            find the result you trust least, and repeat that test.
          </span>
        </div>
      )}
      {showBestNext && (
        <div className="rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50 dark:bg-purple-950/30 px-4 py-3">
          <p className="text-xs font-semibold text-purple-900 dark:text-purple-200">
            Best next tests
            <span className="font-normal">
              {leadTest
                ? ` — the flowchart's next branch first, then ranked by how evenly each splits the ${inPool.length} pool organisms still possible`
                : rankingScope === "pool"
                ? ` — ranked by how evenly each splits the ${inPool.length} pool organisms still possible`
                : ` — ranked by how evenly each splits the ${candidateIds.length} candidates still possible`}
            </span>
          </p>
          <ol className="mt-1.5 space-y-0.5">
            {bestNext.map((r, i) => (
              <li key={r.testId} className="text-xs text-purple-900 dark:text-purple-100">
                {i + 1}. {r.testName} <span className="opacity-70">({r.label})</span>
                {r.flowchartStep && <span className="font-semibold"> · next branch on the flowchart</span>}
              </li>
            ))}
          </ol>
          {leadTest && (
            <p className="text-xs text-purple-900/80 dark:text-purple-200/80 mt-1.5">
              {leadTest.testName} is first because it places your organism in its group before you separate
              the species. That is the order the flowchart follows.
            </p>
          )}
        </div>
      )}

      {/* The plan so far */}
      <PlanPanel rows={report.rows} />

      {/* Ruled out */}
      <RuledOutPanel eliminatedEntries={eliminatedEntries} poolIds={poolIds} usesPool={usesPool} />

      {/* Flowchart with the path taken so far */}
      <FlowchartPanel sectionId={flowchartSectionId} state={flowState} disabledTests={disabledTests} />

      {/* Tests */}
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-1 px-1">
          Available Tests — plan, then enter results
        </p>
        {usesPool && (
          <div className="mb-2 px-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-500 dark:text-slate-400">Rank tests against:</span>
              <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden" role="group" aria-label="Rank tests against">
                {[["pool", "Your unknown pool"], ["all", "The full database"]].map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={rankAgainst === value}
                    onClick={() => setRankAgainst(value)}
                    className={`px-2.5 py-1 text-xs font-medium transition-colors ${
                      rankAgainst === value
                        ? "bg-usafa-blue text-white"
                        : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              {rankingScope === "pool"
                ? `The badges rate each test against the ${inPool.length} organisms still possible in your pool.`
                : rankAgainst === "all"
                ? "The badges rate each test against every candidate in the full database. Use this for practice on a known organism, or to chase a contaminant."
                : "Fewer than two pool organisms are left, so the badges now compare every candidate in the full database."}
            </p>
          </div>
        )}
        <div className="space-y-2">
          {mainTests.length === 0 && (
            <p className="text-sm text-slate-400 text-center py-4">No tests configured for this flowchart section.</p>
          )}
          {mainTests.map(renderCard)}
        </div>
        {otherTests.length > 0 && (
          <details className="mt-3">
            <summary className="text-sm text-slate-500 dark:text-slate-400 cursor-pointer px-1">
              Other tests your lab stocks ({otherTests.length})
            </summary>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1 mb-2 px-1">
              The flowchart for this group does not call for these, but you can record them if you ran them.
            </p>
            <div className="space-y-2">{otherTests.map(renderCard)}</div>
          </details>
        )}
      </div>

      {/* Proceed to final ID */}
      {testsRead >= 1 && (
        <div className="pb-4">
          {focusCount > 1 && (
            <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-xl mb-3 text-sm text-amber-800 dark:text-amber-200">
              <Info className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>
                {poolMode
                  ? `${focusCount} organisms in your pool still fit. Run a test that separates them before you name one.`
                  : `${focusCount} candidates remain. Consider running additional high-discrimination tests before proceeding to final ID.`}
              </span>
            </div>
          )}
          <button
            onClick={() => {
              useSessionStore.setState((s) => ({
                phaseCompleted: { ...s.phaseCompleted, 3: true },
                currentPhase: 4,
                lastModifiedAt: new Date().toISOString(),
              }));
            }}
            className={`w-full flex items-center justify-center gap-2 font-medium py-3 rounded-xl transition-colors ${
              focusCount <= (poolMode ? 1 : 3)
                ? "bg-usafa-blue hover:bg-usafa-blue-light text-white"
                : "bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300"
            }`}
          >
            Proceed to Final Identification
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
