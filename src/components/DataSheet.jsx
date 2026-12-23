import { useNavigate } from "react-router";
import { useSessionStore } from "../stores/useSessionStore";
import { useMemo } from "react";
import { organisms } from "../data/organisms";
import Card from "./shared/Card";
import Badge from "./shared/Badge";
import { ClipboardList, CheckCircle2, Circle, ArrowRight, XCircle } from "lucide-react";
import { buildReport, pairNames, poolEvidence, shortDate } from "../utils/report";
import { usePoolIds } from "../utils/usePool";

function ResultCell({ result }) {
  if (result === undefined || result === null) {
    return <span className="text-slate-300 dark:text-slate-600">—</span>;
  }
  if (typeof result === "object") {
    return (
      <span className="text-xs text-slate-600 dark:text-slate-300">
        {Object.entries(result).map(([k, v]) => `${k[0].toUpperCase()}: ${v}`).join(" / ")}
      </span>
    );
  }
  const lc = String(result).toLowerCase();
  const isPos = lc === "positive" || lc === "acid" || lc === "acid and gas" || lc === "sensitive" || lc === "alpha" || lc === "beta";
  const isNeg = lc === "negative" || lc === "resistant" || lc === "gamma";
  const colorClass = isPos
    ? "text-green-700 dark:text-green-400"
    : isNeg
    ? "text-red-700 dark:text-red-400"
    : lc === "variable" || lc === "unclear"
    ? "text-amber-700 dark:text-amber-400"
    : "text-slate-700 dark:text-slate-200";
  return (
    <span className={`font-medium capitalize text-sm ${colorClass}`}>
      {result}
    </span>
  );
}

export default function DataSheet() {
  const navigate = useNavigate();
  const cadetName = useSessionStore((s) => s.cadetName);
  const partnerName = useSessionStore((s) => s.partnerName);
  const testPlan = useSessionStore((s) => s.testPlan);
  const candidateIds = useSessionStore((s) => s.candidateIds);
  const eliminatedEntries = useSessionStore((s) => s.eliminatedEntries);
  const identificationNotes = useSessionStore((s) => s.identificationNotes);
  const poolIds = usePoolIds();
  const labSection = useSessionStore((s) => s.labSection);
  const cultureNumber = useSessionStore((s) => s.cultureNumber);
  const incident = useSessionStore((s) => s.incident);
  const gramStain = useSessionStore((s) => s.gramStain);
  const endosporeResult = useSessionStore((s) => s.endosporeResult);
  const acidFastResult = useSessionStore((s) => s.acidFastResult);
  const capsuleResult = useSessionStore((s) => s.capsuleResult);
  const colonyMorphology = useSessionStore((s) => s.colonyMorphology);
  const testResults = useSessionStore((s) => s.testResults);
  const proposedOrganismId = useSessionStore((s) => s.proposedOrganismId);
  const customOrganismName = useSessionStore((s) => s.customOrganismName);
  const identificationConfirmed = useSessionStore((s) => s.identificationConfirmed);
  const identificationConfidence = useSessionStore((s) => s.identificationConfidence);

  const proposedOrg = proposedOrganismId ? organisms.find((o) => o.id === proposedOrganismId) : null;
  const proposedName = proposedOrg?.name || customOrganismName;
  const { names, joined } = pairNames(cadetName, partnerName);

  // The same rows the exported PDF prints: every test planned or run, with
  // its reason, its result, and what it ruled out
  const report = useMemo(
    () => buildReport(
      { testResults, testPlan, eliminatedEntries, candidateIds, gramStain, endosporeResult, acidFastResult, capsuleResult },
      [...poolIds]
    ),
    [testResults, testPlan, eliminatedEntries, candidateIds, gramStain, endosporeResult, acidFastResult, capsuleResult, poolIds]
  );

  // Empty state — no investigation started
  if (!cadetName && !incident?.scenario) {
    return (
      <div className="flex flex-col items-center justify-center min-h-full gap-4 p-8 text-center">
        <div className="w-16 h-16 rounded-full bg-usafa-blue/10 dark:bg-usafa-blue/20 flex items-center justify-center">
          <ClipboardList className="w-8 h-8 text-usafa-blue dark:text-blue-400" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">No Data to Display</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
            Your data sheet will populate automatically as you work through the identification workflow.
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

  // Group tests by category for data sheet display
  const morphTests = [
    { label: "Gram Reaction", value: gramStain.reaction },
    { label: "Cell Shape", value: gramStain.shape },
    { label: "Arrangement", value: gramStain.arrangement },
    { label: "Endospore", value: endosporeResult },
    { label: "Acid-Fast", value: acidFastResult },
    { label: "Capsule", value: capsuleResult },
    { label: "Notes", value: gramStain.notes },
  ];

  const culturalTests = [
    { label: "Colony Size", value: colonyMorphology.size },
    { label: "Colony Shape", value: colonyMorphology.shape },
    { label: "Margin", value: colonyMorphology.margin },
    { label: "Elevation", value: colonyMorphology.elevation },
    { label: "Surface Texture", value: colonyMorphology.surfaceTexture },
    { label: "Pigment", value: colonyMorphology.pigment },
    { label: "Opacity", value: colonyMorphology.opacity },
    { label: "Growth Medium", value: colonyMorphology.growthMedium },
  ];

  const Section = ({ title, rows }) => (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 px-1">
        {title}
      </h3>
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
        {rows.map((row, i) => (
          <div
            key={i}
            className={`flex items-start gap-3 px-3 py-2 ${
              i % 2 === 0 ? "bg-white dark:bg-slate-800" : "bg-slate-50 dark:bg-slate-700/40"
            } ${i > 0 ? "border-t border-slate-100 dark:border-slate-700" : ""}`}
          >
            <span className="text-xs text-slate-500 dark:text-slate-400 w-40 flex-shrink-0 pt-0.5">{row.label}</span>
            <div className="flex-1">
              <ResultCell result={row.result ?? row.value} />
              {row.notes && <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5 italic">{row.notes}</p>}
              {row.recordedAt && (
                <p className="text-xs text-slate-300 dark:text-slate-600">
                  {new Date(row.recordedAt).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-5">
      {/* Header */}
      <Card>
        <div className="flex items-center gap-2 mb-3">
          <ClipboardList className="w-5 h-5 text-usafa-blue" />
          <h1 className="font-bold text-slate-900 dark:text-slate-100">Unknown ID Data Sheet</h1>
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">{names.length > 1 ? "Cadets" : "Cadet Name"}</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">{joined || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Lab Section</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">{labSection || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Culture Number</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">{cultureNumber || "—"}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Date</p>
            <p className="font-medium text-slate-900 dark:text-slate-100">{new Date().toLocaleDateString()}</p>
          </div>
          {incident.scenario && (
            <div className="col-span-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">Incident Scenario</p>
              <p className="text-sm text-slate-700 dark:text-slate-300">{incident.scenario}</p>
            </div>
          )}
        </div>
      </Card>

      {/* Final ID */}
      {proposedName && (
        <Card className={identificationConfirmed ? "border-green-300 dark:border-green-700" : ""}>
          <div className="flex items-center gap-2 mb-2">
            {identificationConfirmed
              ? <CheckCircle2 className="w-5 h-5 text-green-500" />
              : <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600" />}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {identificationConfirmed ? "Confirmed Identification" : "Proposed Identification"}
            </span>
          </div>
          <p className="text-lg font-bold italic text-usafa-blue dark:text-blue-400">{proposedName}</p>
          <div className="flex flex-wrap gap-2 mt-2">
            {proposedOrg && <Badge variant={`bsl${proposedOrg.bslLevel}`}>BSL-{proposedOrg.bslLevel}</Badge>}
            {customOrganismName && !proposedOrg && <Badge variant="info">Write-in ID</Badge>}
            {identificationConfidence && (
              <Badge variant={identificationConfidence === "high" ? "positive" : identificationConfidence === "medium" ? "variable" : "critical"}>
                {identificationConfidence} confidence
              </Badge>
            )}
          </div>
          {identificationNotes && (
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-2 whitespace-pre-line">{identificationNotes}</p>
          )}
        </Card>
      )}

      {/* Morphological section */}
      <Section title="Morphological Characteristics" rows={morphTests.filter((r) => r.value)} />

      {/* Cultural characteristics */}
      {culturalTests.some((r) => r.value) && (
        <Section title="Cultural Characteristics" rows={culturalTests.filter((r) => r.value)} />
      )}

      {/* Test plan and results */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 px-1">
          Test Plan and Results
        </h3>
        {report.rows.length === 0 ? (
          <Card>
            <p className="text-sm text-slate-400 dark:text-slate-500 text-center py-4">
              No tests planned or recorded yet. Write your plan and enter results in Phase 3 of the Workflow tab.
            </p>
          </Card>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden divide-y divide-slate-100 dark:divide-slate-700">
            {report.rows.map((r, i) => (
              <div key={r.testId} className={`px-3 py-2.5 ${i % 2 === 0 ? "bg-white dark:bg-slate-800" : "bg-slate-50 dark:bg-slate-700/40"}`}>
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{i + 1}. {r.name}</p>
                  {r.status === "planned" ? (
                    <span className="text-xs text-blue-700 dark:text-blue-300 flex-shrink-0">planned</span>
                  ) : r.status === "unclear" ? (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-400 flex-shrink-0">unclear, repeat needed</span>
                  ) : (
                    <span className="flex-shrink-0 text-right"><ResultCell result={r.result} /></span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  <span className="text-slate-400 dark:text-slate-500">Why: </span>
                  {r.reason || <em className="text-amber-700 dark:text-amber-400">no reason recorded</em>}
                  {r.reason && r.plannedAt && (
                    <span className="text-slate-400 dark:text-slate-500">
                      {" "}· written {shortDate(r.plannedAt)}{r.reasonAfterResult ? ", after the result" : ""}
                    </span>
                  )}
                </p>
                {r.status !== "planned" && r.recordedAt && (
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Read {shortDate(r.recordedAt)}{r.notes ? ` · ${r.notes}` : ""}
                  </p>
                )}
                {r.history.map((h, j) => (
                  <p key={j} className="text-xs text-slate-400 dark:text-slate-500">
                    Earlier read: {h.result}{h.recordedAt ? ` · ${shortDate(h.recordedAt)}` : ""}{h.notes ? ` · ${h.notes}` : ""}
                  </p>
                ))}
                {r.ruledOut.length > 0 && (
                  <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">Ruled out: <em>{r.ruledOut.join(", ")}</em></p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Where each pool organism stands */}
      {report.pool && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2 px-1">
            Unknown Pool: Evidence For and Against
          </h3>
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden divide-y divide-slate-100 dark:divide-slate-700">
            {report.pool.map((row) => (
              <div key={row.id} className="flex items-start gap-2 px-3 py-2 bg-white dark:bg-slate-800">
                {row.status === "fits"
                  ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-500" />
                  : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-400" />}
                <div className="min-w-0">
                  <p className="text-sm italic text-slate-900 dark:text-slate-100">{row.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{poolEvidence(row)}</p>
                </div>
              </div>
            ))}
          </div>
          {report.otherFits.length > 0 && (
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-2 px-1">
              Outside the pool, these also fit: <em>{report.otherFits.join(", ")}</em>.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
