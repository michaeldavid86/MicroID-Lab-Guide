# MicroID Lab Guide

**A Mobile-First Progressive Web Application for Guided Unknown Bacterial Identification**

Bio 431: Microbiology Lab | United States Air Force Academy
Department of Biology

---

## Overview

MicroID Lab Guide is a free, open-source progressive web application (PWA) designed to guide undergraduate students through the systematic identification of unknown bacterial isolates. Originally developed for USAFA's Bio 431 (Microbiology Lab) unknown identification lab, the app replaces paper-based data sheets with a structured, mobile-friendly digital workflow that enforces proper microbiological reasoning at each decision point.

The application runs entirely in the browser with no backend server, no user accounts, and no data collection. All student data remains on-device in local storage, with optional JSON backup/restore for multi-session lab work.

---

## Pedagogical Context

In the unknown identification lab, pairs of cadets receive an unknown bacterial culture embedded within a fictional operational incident scenario (e.g., a contaminated water trailer at a deployed location). Students must identify the organism using classical microbiological techniques (Gram staining, selective/differential media, biochemical tests) with as few tests as the evidence allows, and produce a one-page Commander's Risk Assessment Memo that communicates the finding to a reader who is not a scientist.

MicroID Lab Guide supports this exercise by:

1. **Enforcing a logical identification workflow** -- students cannot skip ahead without recording observations at each phase
2. **Providing real-time differential narrowing** -- a decision engine eliminates candidate organisms as test results are recorded, making the diagnostic reasoning process visible
3. **Scaffolding test interpretation** -- guided step-by-step interpretation modals walk students through multi-observation tests (e.g., KIA slant/butt/gas/H2S, fermentation acid/gas production) before deriving results
4. **Integrating photo documentation** -- students capture images of Gram stains, colony morphology, and individual test results directly from their phone cameras
5. **Making the plan part of the record** -- each test carries the student's written reason for running it, dated when it was written, so the data sheet shows the reasoning as well as the results
6. **Generating formatted deliverables** -- PDF identification data sheets and Commander's Risk Assessment Memos are produced directly from recorded data

---

## Application Architecture

### Four-Phase Identification Workflow

| Phase | Name | Description |
|-------|------|-------------|
| 1 | Initial Observations | Gram stain (reaction, shape, arrangement), endospore, acid-fast, and capsule stains, colony morphology, photo documentation |
| 2 | Flowchart Routing | Automated routing to the appropriate diagnostic branch based on Gram reaction and cell shape (e.g., Gram-positive cocci, Gram-negative rods), with the full decision tree shown and the student's path highlighted as results are recorded |
| 3 | Biochemical Testing | A dated, written reason for each test (the test plan; a reason added after the result is marked as such), test selection from a list ranked by discrimination value, result recording with guided interpretation, "unclear" results that can be repeated without losing the first read, photo upload per test, and a plain-language explanation of why each organism was ruled out |
| 4 | Final Identification | Organism selection from remaining candidates, automated sanity check against recorded results, confidence assessment |

### Decision Engine

The app includes a rule-based differential elimination engine that operates against a database of 39 organisms commonly encountered in clinical and environmental microbiology courses. The engine:

- Filters organisms by Gram reaction and cell shape after Phase 1
- Eliminates candidates whose expected test results conflict with observed results after each Phase 3 entry
- Ranks remaining available tests by discrimination value (expected information gain) to guide efficient test selection. By default the ranking and the candidate count use the semester's unknown pool; a switch on the testing screen ranks against the full database instead
- Against the unknown pool, the flowchart's next branch leads the list whenever it separates the organisms still possible (oxidase before KIA for a Gram-negative rod), so the recommended route matches the flowchart. Against the full database the list is a pure ranking
- Shows two counts throughout: organisms still possible in the unknown pool, and candidates still possible in the full database
- Treats a result recorded as "unclear" as no evidence: it eliminates nothing, and earlier reads are kept when the test is repeated
- Runs a sanity check at Phase 4 that flags any recorded results inconsistent with the proposed identification

### Guided Interpretation Modals

Certain biochemical tests require students to make multiple sequential observations before arriving at a result. The app provides step-by-step interpretation wizards for:

- **KIA (Kligler's Iron Agar)**: 4-step compound observation (slant color, butt color, gas production, H2S production)
- **Fermentation tests** (10 sugars): 2-step observation (acid production, gas production)
- **Nitrate Reduction**: 2-step conditional (initial color after reagent, zinc dust confirmation if negative)
- **Hemolysis**: 1-step direct classification (alpha/beta/gamma)
- **MacConkey agar**: growth and colony color (lactose fermentation)
- **Thioglycollate broth**: where growth sits in the tube (oxygen use)

Each modal derives the final result from the student's observations, displays the underlying first-principle reasoning, and offers a "manual override" escape hatch for ambiguous results.

### Organism Database

The application includes profiles for 39 organisms across BSL-1 and BSL-2 classifications, each containing:

- Expected Gram stain and morphological characteristics
- Expected results for all available biochemical tests
- Clinical significance and disease associations
- Operational threat context (biodefense, food/water safety, nosocomial)
- BSL classification

### Reference Library

A searchable, categorized reference library provides protocol summaries for 69 staining techniques, selective/differential media, enzymatic tests, and antibiotic sensitivity tests. Each entry includes the procedure overview, positive/negative result descriptions, clinical significance, and the underlying biochemical principle.

---

## Technical Specification

### Technology Stack

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Framework | React 19 | UI component architecture |
| Build Tool | Vite 6 | Development server and production bundler |
| Styling | Tailwind CSS 4 | Utility-first CSS framework |
| State Management | Zustand | Lightweight state with localStorage persistence |
| Routing | React Router 7 | Client-side SPA navigation |
| Icons | Lucide React | Consistent SVG icon set |
| Deployment | Static hosting (Netlify) | No backend required |

### Key Technical Characteristics

- **Progressive Web App (PWA)**: Installable to device home screen via Safari "Add to Home Screen" on iOS or Chrome install prompt on Android. Runs in standalone mode without browser chrome.
- **Offline-capable**: A service worker (Workbox, via vite-plugin-pwa) precaches the app shell, organism data, test references, and reference images at install time, so the app cold-starts and runs fully offline after the first visit. No network requests are made during use.
- **Mobile-first responsive design**: Designed for iPhone and Android phone screens (375px viewport). Fully functional on tablet and desktop.
- **Client-side only**: Zero backend dependencies. No server, no database, no API calls. All data stays on the student's device.
- **On-device persistence**: Session state (results, observations, notes) is persisted to localStorage via Zustand's persist middleware; lab photos are stored separately in IndexedDB (which has a far larger quota than localStorage) and survive app restarts.
- **Photo compression**: Camera uploads are compressed client-side via HTML5 Canvas (max 1200px width, JPEG at 75% quality) to keep each image around ~200KB.
- **Backup/restore**: Students can save their full session as a JSON file (through the share sheet on phones) and restore it on a different device or after browser data is cleared. A restore option is offered on the empty start screen.
- **Dark mode**: Supports system-level dark mode preference with manual toggle.
- **Production bundle**: ~605KB JavaScript + ~50KB CSS (gzipped: ~172KB + ~9KB); the PDF library is loaded separately on first export. No external CDN dependencies at runtime.

### File Structure

```
src/
  components/
    Dashboard.jsx              # Investigation overview + backup/restore
    DataSheet.jsx              # Live identification data sheet view
    ExportView.jsx             # Print-to-PDF data sheet + Commander's memo
    PhotoGallery.jsx           # Lab photo log + reference gallery
    ReferenceLibrary.jsx       # Searchable test/media/stain reference
    incident/
      IncidentForm.jsx         # New investigation intake form
    layout/
      Header.jsx               # App header + Start Over button
      TabBar.jsx               # 6-tab bottom navigation
    shared/
      Badge.jsx, Card.jsx, Modal.jsx, ConfirmModal.jsx, ErrorBoundary.jsx
      Portal.jsx               # Draws pop-ups above the fixed header and tab bar
      UpdatePrompt.jsx, InstallCheck.jsx
    workflow/
      WorkflowContainer.jsx    # Phase state machine + stepper
      Phase1Initial.jsx        # Gram stain + morphology + photo upload
      Phase2Flowchart.jsx      # Diagnostic branch routing
      FlowchartTree.jsx        # Decision tree with the path taken highlighted
      Phase3Biochemical.jsx    # Test cards + guided interpretation
      Phase4FinalId.jsx        # Organism selection + sanity check
      InterpretationModal.jsx  # Step-by-step result derivation wizard
  data/
    organisms.js               # 39 organism profiles
    tests.js                   # 46 test and stain definitions
    flowcharts.js              # Diagnostic branching logic
    courseConfig.js            # Course-wide default: tests the classroom does not stock
  stores/
    useSessionStore.js         # Zustand session state (persisted)
    useAppStore.js             # App preferences, course setup, answer key
  utils/
    decisionEngine.js          # Elimination, ranking, sanity check
    photoUtils.js              # Camera image compression
    courseConfig.js            # Class codes, unknown pool, identifiability check
    flowPath.js                # Resolves the flowchart path from recorded results
    grading.js                 # Answer-key grading and class summary CSV
    pdfExport.js               # Data sheet and memo PDF generation
    report.js                  # Test plan, results, and pool evidence for the documents
    deliverFile.js             # Share sheet on phones, download elsewhere
tests/
  unknowns.test.js             # Regression tests (run with: npm test)
  spring2027.test.js           # Course setup, shortest plans, records, documents
```

---

## Course Setup and Instructor Tools

The gear icon in the header opens **Course Setup**, which needs no server or account:

- **Tests available** -- switch off any test the classroom does not stock. Hidden tests are removed from the workflow and from the recommended-test ranking; results already recorded are kept.
- **Unknown pool** -- choose which organisms are in this semester's pool of assigned unknowns (marked with a star for students). The app counts candidates and ranks tests against this pool. Organisms outside the pool stay in the database so contaminants can still be recognized.
- **Identifiability check** -- the screen warns when two pool organisms can no longer be separated with the tests that remain.
- **Class code** -- a short code (e.g., `MID-3F0A`) captures the setup; students type it into the same screen to match the instructor's configuration. Course-wide defaults are set in `src/data/courseConfig.js` (stocked tests) and by the `isAssignableUnknown` flag in `src/data/organisms.js` (the pool), so a class that uses the defaults needs no code.

**Instructor Tools** (linked from Course Setup) provide:

- **Answer key** -- culture number to organism, stored only in the instructor's browser. It is never part of the published app, class codes, or student backup files.
- **Answer check** -- load students' backup files (or check the device in hand) to see each final identification marked correct or incorrect against the key.
- **Class summary** -- export the graded list as a CSV file.

---

## Export Outputs

Both documents are generated on the device as PDF files (shared through the system share sheet on phones, downloaded directly on computers), with a print option as a fallback.

### Identification Data Sheet (PDF)

A formatted data sheet containing:
- Both partners' names, lab section, culture number, date
- Incident scenario and sample metadata
- Final organism identification, BSL level, confidence, and the students' reasoning
- Morphological characteristics (Gram stain, arrangement, colony morphology)
- Test plan and results: for each test, the reason written for it and when, the result and when it was read, any earlier or unclear reads, and which pool organisms the result ruled out
- Unknown pool table: for every organism in the pool, whether it still fits and the result that ruled it out
- Lab photo documentation grid (embedded as base64 images)

### Commander's Risk Assessment Memo

A one-page memorandum. The app supplies the heading, a line of the results on record, the signature block, and the incident as reported; the students write five parts:
1. Bottom line
2. Evidence
3. Risk
4. Recommendation
5. Limits

plus a statement of AI use. The export screen shows a live word count and whether the memo still fits on one page.

---

## Deployment

MicroID Lab Guide is deployed as a static site. The production build (`npm run build`) produces a `dist/` folder that can be hosted on any static hosting provider:

- **Netlify** (recommended): Drag-and-drop `dist/` folder. Includes `_redirects` file for SPA route handling.
- **GitHub Pages**: Push `dist/` contents to a `gh-pages` branch.
- **Any web server**: Serve `dist/index.html` for all routes (SPA fallback).

No environment variables, API keys, or server configuration required.

### Student Installation (PWA)

1. Open the hosted URL in Safari (iOS) or Chrome (Android)
2. Tap Share > "Add to Home Screen"
3. The app appears on the home screen and opens in standalone mode

---

## Development

### Prerequisites

- Node.js 18+
- npm

### Setup

```bash
git clone <repository-url>
cd bio-431-app
npm install
npm run dev      # Development server at http://localhost:5173
npm run build    # Production build to dist/
```

---

## Course Integration

MicroID Lab Guide was developed for use in USAFA's Bio 431: Microbiology Lab course, specifically supporting the unknown bacterial identification lab. The application is designed to be:

- **Drop-in compatible** with existing unknown identification learning objectives
- **Supplementary, not replacement** -- the app guides workflow and captures data but does not replace hands-on laboratory technique, microscopy, or instructor evaluation
- **Customizable** -- the organism database, test definitions, and incident scenarios can be modified in the source `data/` files to support different course configurations or organism panels
- **Zero-cost** -- no licensing fees, subscriptions, or per-student charges

---

## License

This project is open source and available for educational use.
