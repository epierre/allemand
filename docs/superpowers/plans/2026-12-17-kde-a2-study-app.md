# Zollikon KDE/fide A2 Study App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a zero-backend, mobile-first static web app for an ~A1 adult learner in Zollikon (ZH) preparing for Canton Zürich's KDE/fide A2 Reading & Writing citizenship exam, delivering the reusable app shell, Day-0 Diagnostic (18 auto-scored items + 1 writing check), Module 1 (5 daily 10-minute lessons), and Practice Mistakes review mode.

**Architecture:** Pure, DOM-free ES modules (`src/core/*`) hold all grading, persistence, diagnostic scoring, retry-queue, and schema validation logic so they run directly under Node's `node --test`. Swiss Standard German lesson and diagnostic data live in `content/*.json` loaded dynamically via `content/curriculum.json` (`src/data/loader.js`), driving focused vanilla DOM views (`src/ui/*`) styled with one mobile-first stylesheet (`styles/app.css`).

**Tech Stack:** Vanilla HTML5, CSS3, browser ES Modules (`<script type="module">`), JSON content files, `localStorage` + UTF-8 base64 sync codes, Node.js 20+ built-in `node --test` (zero runtime or dev dependencies).

**Spec:** [2026-12-17-kde-a2-study-app-design.md](file:///home/etn/ecole/etienne/allemand_b1/docs/superpowers/specs/2026-12-17-kde-a2-study-app-design.md)

## Global Constraints

- Zero-build static site: `index.html` at repository root, browser ES modules, zero npm dependencies, zero external CDNs or network fonts; deploys to GitHub Pages and previews over any local HTTP server (`python3 -m http.server`), with no `file://` requirement.
- Node.js 20+ built-in `node --test` (`package.json` with `"type": "module"` and zero dependencies); all modules under `src/core/` and `src/data/` must have zero DOM dependencies.
- Swiss Standard German (*Schweizer Hochdeutsch*): zero `ß` characters anywhere in `content/*.json` German content (`passages`, `choices`, `tokens`, `acceptedOrders`, `sentenceTemplate`, `bank`, `acceptedAnswers`, `scenario`, `bulletPoints`, `modelAnswer`, `theory.examples`); authentic Zollikon/Zürich vocabulary (*Velo*, *Zügeltermin*, *Einwohnerkontrolle*, *Waschküche*, ZVV/SBB).
- Hybrid exercise language: English for navigation, UI controls, theory cards (`<= 120` words), 1-line explanations, rubrics, and grammar drill `prompt`/`cue`; Swiss Standard German + optional `hintEn` / `scenarioHintEn` / `bulletHintsEn` behind a collapsed **"Show English hint"** toggle for reading items (`passageId` present) and `writing-rubric` tasks.
- Persistence: `localStorage` key `kde_a2_study_v1`, schema `version: 1`, UTF-8 safe base64 sync codec (`TextEncoder`/`TextDecoder`).
- Mobile-first UX: `375px+` mobile screens up to desktop, `>= 44px` touch targets, index-tracked tap-to-place word tiles (no drag-and-drop), `ä ö ü Ä Ö Ü` cursor-insert helper bar on every text input and textarea, desktop `Enter` submit.
- Pass 1 / Pass 2 boundary: dynamically load active modules from `content/curriculum.json`; resolve Mistake Bank items across `diagnostic.json` and all active modules; implement the 5 core item types (`multiple-choice`, `true-false`, `word-order`, `fill-blank`, `writing-rubric`); display Modules 2–6 as read-only upcoming roadmap items.

## Review Focus

1. **German umlauts (`ä ö ü Ä Ö Ü`) in cross-device sync codes:** Exporting state containing German writing drafts with umlauts on one device and importing on another must round-trip losslessly without `btoa`/`atob` Latin1 errors. *(Pinned in Task 2: `tests/storage.test.js`)*
2. **Corrupted, truncated, or wrong-version sync codes and `localStorage` payloads:** Importing invalid base64, malformed JSON, or unsupported `version` must return `{ ok: false, error }` and never overwrite existing progress; corrupted `localStorage` must fall back cleanly to an empty state. *(Pinned in Task 2: `tests/storage.test.js`)*
3. **Duplicate tokens & capitalization/punctuation leaks in `word-order`:** Sentences containing duplicate words (e.g., `und`, `ich`, `sie`) must track tiles by original array index so placing/removing one copy leaves the other untouched, while grading normalizes case and `ß`→`ss` and content validation rejects trailing punctuation on tokens. *(Pinned in Task 1: `tests/grading.test.js` and Task 4: `tests/content.test.js`)*
4. **Stage 3 Retry Round infinite loop & Mistake Bank duplicates:** Missing an item 3 times in a lesson (1 first-pass miss + 2 retry misses) must trigger `mustAcknowledgeReveal` so the student finishes inside 10 minutes; missing the same `itemId` across diagnostic and a lesson must not duplicate entries, and re-missing a previously resolved item must set `resolved: false`. *(Pinned in Task 2: `tests/storage.test.js` and Task 3: `tests/session.test.js`)*
5. **Silent authoring bugs in `content/*.json`:** A stray `ß`, missing `___` in `fill-blank`, broken `passageId`, `acceptedOrder` referencing a token missing from `tokens[]`, theory card `> 120` words, or duplicate `id` across `diagnostic.json` and `module-01.json` must fail `tests/content.test.js`. *(Pinned in Tasks 4 & 5: `tests/content.test.js`)*

---

## File Structure

- `package.json` — `"type": "module"`, `"scripts": { "test": "node --test" }`, zero dependencies.
- `index.html` — Root SPA shell loading `styles/app.css` and `src/main.js`.
- `styles/app.css` — Calm, high-contrast Swiss editorial mobile-first CSS (`375px+`, `>= 44px` tap targets, tiles, banners, drawers, modals).
- `src/core/grading.js` — German normalization (`ß`→`ss`, whitespace, punctuation, case), word counting, writing-unlock threshold, and 5-type `gradeItem`.
- `src/core/storage.js` — `kde_a2_study_v1` persistence helpers, diagnostic/lesson recording, Mistake Bank management, UTF-8 base64 sync codec.
- `src/core/diagnostic.js` — 80%/50% bucket tiering, 18-item + separate 0–4 writing scoring, Module 1 / Pass 2 recommendations, plain-text summary formatter.
- `src/core/session.js` — Stage 3 Retry Round state machine with 2-miss anti-stuck reveal guard, plus Practice Mistakes 8-item queue builder.
- `src/core/contentSchema.js` — Full bundle validator (`curriculum.json`, `diagnostic.json`, active module JSONs).
- `src/data/loader.js` — Dynamic HTTP JSON loader reading `curriculum.json` and indexing active modules, lessons, items, and passages.
- `src/ui/dom.js` — Minimal DOM helpers, cursor-aware character insertion (`ä ö ü`), clipboard copy helper.
- `src/ui/exerciseRenderer.js` — Composable renderer for all 5 exercise types, passage card, collapsed English hint toggle, and umlaut bar.
- `src/ui/homeView.js` — Dashboard, next-action card, active/upcoming curriculum roadmap, Export/Import Sync modal, Reset confirmation modal.
- `src/ui/diagnosticView.js` — Intro, 19-step straight-through diagnostic runner, Results + Action Plan + Answer Review + Copy Summary.
- `src/ui/lessonView.js` — 4-stage 10-min lesson flow, "Review Rule" drawer, Retry Round UI, elapsed timer, Lesson Complete summary.
- `src/ui/mistakesView.js` — Practice Mistakes runner resolving first-try hits cleanly.
- `src/main.js` — App bootstrap, `file://` helpful guard, screen router.
- `content/curriculum.json`, `content/diagnostic.json`, `content/module-01.json` — Curriculum index, Day-0 Diagnostic, and Module 1 (5 lessons).
- `tests/*.test.js` — Node built-in test suites (`grading`, `storage`, `diagnostic`, `session`, `content`, `loader`).

---

### Task 1: Project Scaffold + Grading & German Normalization Engine

**Files:**
- Create: `package.json`
- Create: `src/core/grading.js`
- Test: `tests/grading.test.js`

**Interfaces:**
- Consumes: none.
- Produces (`src/core/grading.js`):
  - `normalizeGerman(text, { caseSensitive = false, trimPunctuation = true } = {}) -> string`
  - `countWords(text) -> number`
  - `isWritingUnlocked(draftText, draftedOnPaper) -> boolean`
  - `gradeItem(item, response) -> { correct: boolean, expectedDisplay: string, explanation: string, score?: number, total?: number }`

- [ ] **Step 1: Create `package.json` and write the failing test suite `tests/grading.test.js`**

Create `package.json` with `"name": "allemand-b1-kde-a2"`, `"private": true`, `"type": "module"`, `"scripts": { "test": "node --test" }`.

Write `tests/grading.test.js` asserting:
```js
import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGerman, countWords, isWritingUnlocked, gradeItem } from "../src/core/grading.js";

test("normalizeGerman normalizes Swiss ss, whitespace, trailing punctuation, and case", () => {
  assert.equal(normalizeGerman("  große   Strasse! "), "grosse strasse");
  assert.equal(normalizeGerman("Sie", { caseSensitive: true }), "Sie");
  assert.equal(normalizeGerman("sie", { caseSensitive: true }), "sie");
  assert.equal(normalizeGerman("Ja!", { trimPunctuation: false }), "ja!");
});

test("countWords and isWritingUnlocked enforce >= 10 words or paper draft toggle", () => {
  assert.equal(countWords("   \n\t "), 0);
  assert.equal(countWords("Guten Tag, ich komme morgen."), 5);
  assert.equal(isWritingUnlocked("eins zwei drei vier fünf sechs sieben acht neun", false), false);
  assert.equal(isWritingUnlocked("eins zwei drei vier fünf sechs sieben acht neun zehn", false), true);
  assert.equal(isWritingUnlocked("", true), true);
});

test("gradeItem scores multiple-choice and true-false", () => {
  const mc = { id: "mc1", type: "multiple-choice", skillTag: "verb-position-2", prompt: "Q", choices: ["A", "B"], correctIndex: 1, explanation: "B is right." };
  assert.deepEqual(gradeItem(mc, 1), { correct: true, expectedDisplay: "B", explanation: "B is right." });
  assert.equal(gradeItem(mc, 0).correct, false);

  const tf = { id: "tf1", type: "true-false", skillTag: "swiss-reading-a1", prompt: "S", correct: false, explanation: "No Sundays." };
  assert.equal(gradeItem(tf, false).correct, true);
  assert.equal(gradeItem(tf, true).expectedDisplay, "Falsch");
});

test("gradeItem scores word-order by token index array, handling duplicate tokens", () => {
  const wo = {
    id: "wo1",
    type: "word-order",
    skillTag: "verb-position-2",
    prompt: "Order the sentence",
    tokens: ["ich", "und", "du", "und", "er", "kommen"],
    acceptedOrders: [
      ["ich", "und", "du", "und", "er", "kommen"],
      ["du", "und", "ich", "und", "er", "kommen"]
    ],
    explanation: "Verb stays at the end or Position 2."
  };
  assert.equal(gradeItem(wo, [2, 1, 0, 3, 4, 5]).correct, true);
  assert.equal(gradeItem(wo, [5, 0, 1, 2, 3, 4]).correct, false);
});

test("gradeItem scores fill-blank with Swiss ss and optional case sensitivity", () => {
  const fb1 = { id: "fb1", type: "fill-blank", skillTag: "present-tense-separable", prompt: "Fill", sentenceTemplate: "Ich ___ in Zollikon.", mode: "type", acceptedAnswers: ["heisse"], explanation: "heissen -> ich heisse" };
  assert.equal(gradeItem(fb1, " heiße ").correct, true);
  assert.equal(gradeItem(fb1, "HEISSE.").correct, true);

  const fb2 = { id: "fb2", type: "fill-blank", skillTag: "questions-negation", prompt: "Polite", sentenceTemplate: "Haben ___ Zeit?", mode: "type", acceptedAnswers: ["Sie"], caseSensitive: true, explanation: "Polite Sie is capitalized." };
  assert.equal(gradeItem(fb2, "Sie").correct, true);
  assert.equal(gradeItem(fb2, "sie").correct, false);
});

test("gradeItem tallies writing-rubric checks", () => {
  const wr = { id: "w1", type: "writing-rubric", skillTag: "writing-message", scenario: "S", bulletPoints: ["1", "2", "3"], targetWords: { min: 30, max: 40 }, modelAnswer: "Hallo!", checklist: [{ id: "a", label: "A" }, { id: "b", label: "B" }] };
  assert.deepEqual(gradeItem(wr, { checks: { a: true, b: false } }), {
    correct: true,
    expectedDisplay: "Hallo!",
    explanation: "",
    score: 1,
    total: 2
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/grading.test.js`
Expected: FAIL with module not found `../src/core/grading.js`.

- [ ] **Step 3: Implement `src/core/grading.js`**

Implement `normalizeGerman`, `countWords`, `isWritingUnlocked`, and `gradeItem` cleanly:
- `normalizeGerman`: replace `ß` with `ss`, trim and collapse internal `\s+` to a single space, strip trailing `[.!?]+` if `trimPunctuation` is true (re-trimming after punctuation strip), and `.toLowerCase()` unless `caseSensitive` is true.
- `gradeItem` supports `word-order` receiving either `number[]` (token indices mapped via `item.tokens`) or `string[]`, comparing normalized token sequences against `item.acceptedOrders` (`expectedDisplay` capitalizes the first token of `acceptedOrders[0]` plus `item.endPunctuation ?? "."`). For `true-false`, `expectedDisplay` is `"Richtig"` when `true` and `"Falsch"` when `false`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/grading.test.js`
Expected: PASS (all 5 tests pass).

- [ ] **Step 5: Commit**

```bash
git add package.json src/core/grading.js tests/grading.test.js
git commit -m "feat: add German grading and normalization engine"
```

---

### Task 2: Persisted Progress Store, Mistake Bank & UTF-8 Sync Codec

**Files:**
- Create: `src/core/storage.js`
- Test: `tests/storage.test.js`

**Interfaces:**
- Consumes: none.
- Produces (`src/core/storage.js`):
  - `STORAGE_KEY = "kde_a2_study_v1"`, `STATE_VERSION = 1`
  - `createEmptyState() -> State`
  - `loadState(storage) -> State`
  - `saveState(storage, state) -> void`
  - `resetState(storage) -> State`
  - `recordDiagnosticResult(state, diagnosticPayload) -> State`
  - `recordLessonResult(state, lessonId, lessonPayload) -> State`
  - `addMistakes(state, entries: { itemId, source, skillTag }[]) -> State`
  - `resolveMistake(state, itemId) -> State`
  - `getUnresolvedMistakes(state) -> MistakeEntry[]`
  - `encodeSyncCode(state) -> string`
  - `decodeSyncCode(code) -> { ok: true, state: State } | { ok: false, error: string }`

- [ ] **Step 1: Write the failing test suite `tests/storage.test.js`**

Test with an in-memory mock `Storage` (`getItem`/`setItem`/`removeItem`), explicitly pinning Review Focus #1, #2, and #4:
- `loadState` returns empty `{ version: 1, diagnostic: null, lessons: {}, mistakeBank: [] }` when missing, invalid JSON, or `version !== 1`.
- `recordDiagnosticResult` and `recordLessonResult` store immutable copies matching the spec's `kde_a2_study_v1` schema (`firstTryCorrect`, `firstTryTotal`, `durationSec`, `bucketScores`, `writingDraft`, `writingChecks`).
- `addMistakes` deduplicates by `itemId` across diagnostic and lessons, and re-opens (`resolved: false`) an existing resolved entry if missed again; `resolveMistake` sets `resolved: true`; `getUnresolvedMistakes` filters resolved entries out.
- `encodeSyncCode` / `decodeSyncCode` round-trips a state containing Swiss umlauts (`"Grüsse aus Zürich, ä ö ü Ä Ö Ü — Velo und Strasse"`) losslessly via `TextEncoder`/`TextDecoder`.
- `decodeSyncCode` rejects empty string, corrupted/truncated base64, non-JSON payload, missing `lessons`/`mistakeBank`, and `version: 99` with `{ ok: false, error: "..." }`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/storage.test.js`
Expected: FAIL with module not found `../src/core/storage.js`.

- [ ] **Step 3: Implement `src/core/storage.js`**

Use `TextEncoder`/`TextDecoder` with `btoa`/`atob` over binary byte strings (`Array.from(bytes, b => String.fromCharCode(b)).join("")`) for Node 20+ and browser compatibility. Enforce pure immutable updates and strict structural validation inside `decodeSyncCode` and `loadState` (`isValidState(parsed)` checking `version === 1`, `lessons` plain object, `mistakeBank` array of valid entries, `diagnostic` null or object).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/storage.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/storage.js tests/storage.test.js
git commit -m "feat: add progress store, mistake bank, and UTF-8 sync codec"
```

---

### Task 3: Diagnostic Scoring, Recommendations & Drill/Retry Session Engine

**Files:**
- Create: `src/core/diagnostic.js`
- Create: `src/core/session.js`
- Test: `tests/diagnostic.test.js`
- Test: `tests/session.test.js`

**Interfaces:**
- Consumes: `gradeItem` from `src/core/grading.js`; `getUnresolvedMistakes` from `src/core/storage.js`.
- Produces (`src/core/diagnostic.js`):
  - `getBucketTier(correct, total) -> "strong" | "brush-up" | "focus"`
  - `scoreDiagnostic(diagnosticData, curriculum, responsesByItemId, writingDraft, writingChecks) -> DiagnosticResult`
    - `DiagnosticResult`: `{ answers, bucketScores, bucketTiers, writingScore: { checked, total }, writingDraft, writingChecks, skillMissCounts, missedEntries, recommendations, reviewItems }`
  - `buildResultFromSavedDiagnostic(savedDiagnostic, diagnosticData, curriculum) -> DiagnosticResult` (reconstructs full `DiagnosticResult`, `recommendations`, and `reviewItems` from persisted `state.diagnostic` for post-reload Results view and Home `"Recommended"` badges)
  - `buildRecommendations(skillMissCounts, curriculum) -> { module1Lessons: { lessonId, title, skillTag, missCount }[], pass2Modules: { moduleId, title, skillTags: string[] }[] }`
  - `formatDiagnosticSummary(result, curriculum) -> string`
- Produces (`src/core/session.js`):
  - `createDrillSession(items, { enableRetry = true, maxRetryMisses = 2 } = {}) -> DrillSession`
  - `getCurrentItem(session) -> { item, isRetryRound, remainingInRound, retryMissCount } | null`
  - `submitDrillAnswer(session, response) -> { session, result, mustAcknowledgeReveal: boolean, firstAttemptMiss: boolean, firstAttemptHit: boolean }`
  - `acknowledgeRevealedItem(session) -> DrillSession`
  - `isSessionComplete(session) -> boolean`
  - `buildPracticeQueue(state, itemIndex, maxItems = 8) -> ExerciseItem[]`

- [ ] **Step 1: Write failing tests `tests/diagnostic.test.js` and `tests/session.test.js`**

`tests/diagnostic.test.js` asserts:
- `getBucketTier`: `5/6` (`0.833`) -> `"strong"`, `4/6` -> `"brush-up"`, `3/6` -> `"brush-up"`, `2/6` -> `"focus"`, `0/0` -> `"focus"`.
- `scoreDiagnostic`: computes `bucketScores` for `a1-core`, `a2-bridge`, `swiss-reading` independently of `writingScore: { checked, total: 4 }`, generates `missedEntries` (`{ itemId, source: "diagnostic", skillTag }`), and orders `recommendations.module1Lessons` by highest miss count descending (e.g., `verb-position-2` -> `m1-l1`) while listing `pass2Modules` for missed Pass 2 skills (`perfekt`, `swiss-reading-a2`, etc.).
- `formatDiagnosticSummary`: includes bucket ratios/tiers, writing `X/4`, missed `skillTag`s, recommended lessons, and `writingDraft`.
- `buildResultFromSavedDiagnostic`: reconstructs identical `bucketTiers`, `recommendations`, and `reviewItems` from persisted `state.diagnostic` (`answers`, `bucketScores`, `writingDraft`, `writingChecks`).

`tests/session.test.js` asserts:
- Main pass without misses: `firstAttemptHit: true` on each item, `isSessionComplete` becomes `true`, `stats.firstTryCorrect === items.length`.
- Stage 3 Retry Round: missing item #1 on first pass sets `firstAttemptMiss: true`, pushes it into `retryQueue`; after finishing remaining main items, `getCurrentItem` serves `isRetryRound: true`; answering correctly clears it.
- Review Focus #4 anti-stuck guard: missing an item once on main pass + twice in Retry Round sets `mustAcknowledgeReveal: true` and keeps it as current until `acknowledgeRevealedItem(session)` advances cleanly to complete the session.
- `enableRetry: false` (Quick Check / straight mode) never queues retries.
- `buildPracticeQueue`: extracts unresolved items from `state.mistakeBank` using `itemIndex`, caps at `8`, skips resolved items and any missing/retired IDs safely.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/diagnostic.test.js tests/session.test.js`
Expected: FAIL with modules not found.

- [ ] **Step 3: Implement `src/core/diagnostic.js` and `src/core/session.js`**

- In `diagnostic.js`, keep bucket percentages pure (`correct / total`), expose per-item graded review objects (`itemId`, `prompt`, `correct`, `userAnswer`, `expectedDisplay`, `explanation`, `skillTag`), and aggregate misses per `recommendedLessonId` and `pass2Module` from `curriculum.skillTags`.
- In `session.js`, track `queue`, `retryQueue`, `retryMissCounts` (keyed by `item.id`), `pendingRevealItemId`, `firstTrySeen` (`Set`), `firstTryCorrect`, and `firstTryTotal` cleanly using immutable state objects.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/diagnostic.test.js tests/session.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/diagnostic.js src/core/session.js tests/diagnostic.test.js tests/session.test.js
git commit -m "feat: add diagnostic scoring and drill retry session engine"
```

---

### Task 4: Content Validator + Curriculum Metadata & Day-0 Diagnostic JSON

**Files:**
- Create: `src/core/contentSchema.js`
- Create: `content/curriculum.json`
- Create: `content/diagnostic.json`
- Test: `tests/content.test.js`

**Interfaces:**
- Consumes: `countWords` from `src/core/grading.js`.
- Produces (`src/core/contentSchema.js`):
  - `validateContentBundle({ curriculum, diagnostic, modules = [] }) -> { ok: boolean, errors: string[] }` (validates `curriculum` + `diagnostic` always, and validates every module passed in `modules` against `curriculum` metadata so Task 4 can pass `modules: []` and Task 5 passes `modules: [module01]`)

- [ ] **Step 1: Write the failing test `tests/content.test.js` (validator unit checks + live JSON integrity)**

Test negative cases (Review Focus #3 & #5):
- Rejects any `ß` in German fields (`passages[].body`, `choices`, `tokens`, `acceptedOrders`, `sentenceTemplate`, `bank`, `acceptedAnswers`, `scenario`, `bulletPoints`, `modelAnswer`, `theory.examples`).
- Rejects duplicate item `id` across `diagnostic` and `modules`.
- Rejects unknown `skillTag` or missing `passageId`.
- Rejects `word-order` tokens with trailing `.`, `?`, `!` or an `acceptedOrder` whose multiset doesn't match `tokens`.
- Rejects `fill-blank` without `___`, or `mode: "bank"` where `bank` lacks an accepted answer.
- Rejects theory card `summary` > 120 words.
- Rejects diagnostic with wrong bucket counts (must be 6 `a1-core`, 6 `a2-bridge`, 6 `swiss-reading` across `>= 2` passages, plus `writingTask`).
- Validates actual `content/curriculum.json` and `content/diagnostic.json` on disk.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/content.test.js`
Expected: FAIL with missing `contentSchema.js` and JSON files.

- [ ] **Step 3: Implement `src/core/contentSchema.js` and author `content/curriculum.json` + `content/diagnostic.json`**

Ensure `content/curriculum.json` contains:
- `buckets`: `a1-core` ("A1 Sentence Core"), `a2-bridge` ("A1→A2 Bridge"), `swiss-reading` ("Swiss Reading").
- `skillTags`: `verb-position-2`, `present-tense-separable`, `questions-negation`, `modal-verbs`, `swiss-reading-a1`, `writing-message`, `perfekt`, `subordinate-clauses`, `cases-prepositions`, `swiss-reading-a2` (each with `label`, `bucket`, `recommendedLessonId` or `null`, `pass2Module`).
- `modules`: `module-01` (`status: "active"`, `dataPath: "content/module-01.json"`, lessons `m1-l1`..`m1-l5`) + `module-02`..`module-06` (`status: "upcoming"`, concise title & description matching Spec Section 7).

Author `content/diagnostic.json` carefully following the **Hybrid Exercise Language** rule and Zollikon/Zürich everyday context:
- 2 passages: `p-diag-haus` (A1 stairwell/laundry notice in Zollikon: *Waschküche* hours, Sunday ban, cleaning filter) and `p-diag-gemeinde` (A2 *Gemeindeverwaltung Zollikon* / *Einwohnerkontrolle* & ZVV bus/collection notice).
- 18 auto-scored items (strictly `a1-core`: 6, `a2-bridge`: 6, `swiss-reading`: 6) ramping A1 → A2:
  - Grammar items: `prompt` in plain English, sentences/choices/tokens in Swiss Standard German (zero `ß`, `word-order` tokens uncapitalized unless nouns/`Sie`, no trailing punctuation).
  - Reading items (`passageId` set): `prompt`, `choices` in Swiss Standard German + `hintEn` plain-English gloss on every reading item.
- `writingTask` (`writing-rubric`): Swiss Standard German `scenario` (messaging *Arztpraxis Zollikon* to move an appointment), 3 `bulletPoints` (*Leitpunkte*), `scenarioHintEn`, `bulletHintsEn`, `targetWords: { min: 25, max: 40 }`, `paperTip: false`, natural Swiss `modelAnswer` (`ss`), and 4 `checklist` items (`bullets`, `greeting`, `verbPos`, `spelling`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/content.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/contentSchema.js content/curriculum.json content/diagnostic.json tests/content.test.js
git commit -m "feat: add content validator, curriculum index, and Day-0 diagnostic"
```

---

### Task 5: Module 1 Full Content (`content/module-01.json` — 5 Daily Lessons)

**Files:**
- Create: `content/module-01.json`
- Modify: `tests/content.test.js`

**Interfaces:**
- Consumes: `validateContentBundle` (`src/core/contentSchema.js`), `content/curriculum.json`, `content/diagnostic.json`.
- Produces: `content/module-01.json` with 5 complete lessons (`m1-l1`..`m1-l5`).

- [ ] **Step 1: Update `tests/content.test.js` to load and validate `content/module-01.json`**

Add assertions verifying:
- `module-01.json` loads cleanly and passes `validateContentBundle({ curriculum, diagnostic, modules: [module01] })` with `errors: []`.
- Exactly 5 lessons `m1-l1`..`m1-l5` exist, matching exact stage item counts from Spec Section 7:
  - `m1-l1`: `quickCheck` (2), `activeDrill` (5), `microTransfer` (2)
  - `m1-l2`: `quickCheck` (3), `activeDrill` (5), `microTransfer` (2)
  - `m1-l3`: `quickCheck` (3), `activeDrill` (5), `microTransfer` (2)
  - `m1-l4`: `quickCheck` (3), `activeDrill` (5), `microTransfer` (2)
  - `m1-l5`: `quickCheck` (2), `activeDrill` (5, including 3 `swiss-reading-a1` items referencing a lesson passage with `hintEn`), `microTransfer` (1 `writing-rubric` with `paperTip: true`, `scenarioHintEn`, `bulletHintsEn`, `targetWords: { min: 30, max: 40 }`, and 4 checklist items).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/content.test.js`
Expected: FAIL with missing `content/module-01.json`.

- [ ] **Step 3: Author `content/module-01.json`**

Write all 5 lessons in authentic Swiss Standard German (`ss`, Zollikon/Zürich everyday life — *Velo*, *Zügeltermin*, *Einwohnerkontrolle*, *Waschküche*, S16/Bus 910, *Schule Zollikon*, *Arztpraxis*) with concise English theory cards (`<= 120` words, 2–3 examples with `highlight` notes, 1 KDE/fide Exam Trap) and 1-line English explanations on every drill item:
- **`m1-l1` (Verb in Position 2):** S-V-O + time/place inversion (`word-order` with `cue` when fixing Position 1, `fill-blank` bank/type).
- **`m1-l2` (Present Tense & Separable Verbs):** `-e/-st/-t/-en`, *sein/haben*, stem-changers (*fahren, sprechen, lesen, nehmen*), separable prefixes (*anmelden, abfahren, einkaufen, mitbringen*).
- **`m1-l3` (Questions, *Sie* vs. *du*, and *nicht* vs. *kein*):** W-/Yes-No questions, polite *Sie* (`caseSensitive: true` where testing capitalization), *kein* before nouns vs. *nicht*.
- **`m1-l4` (Modal Verbs & *Satzklammer*):** *können, müssen, dürfen, möchten, wollen* + infinitive at end, Swiss house rules & excuses.
- **`m1-l5` (Module 1 Check):** Recap theory card, 2 grammar quick checks, 2 mixed grammar active drills + 3 reading questions on a realistic *Schule / Hausverwaltung Zollikon* notice (with `hintEn`), and 1 guided 30–40 word KDE/fide message (`writing-rubric` with `paperTip: true`, Swiss `scenario`/`bulletPoints`, `scenarioHintEn`/`bulletHintsEn`, Swiss model answer, 4-point checklist).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/content.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add content/module-01.json tests/content.test.js
git commit -m "feat: author Module 1 lessons and validate full content bundle"
```

---

### Task 6: Dynamic Content Loader, App Shell & Reusable Exercise Renderer

**Files:**
- Create: `src/data/loader.js`
- Create: `src/ui/dom.js`
- Create: `src/ui/exerciseRenderer.js`
- Create: `styles/app.css`
- Create: `index.html`
- Test: `tests/loader.test.js`

**Interfaces:**
- Consumes: `gradeItem`, `countWords`, `isWritingUnlocked` from `src/core/grading.js`.
- Produces:
  - `src/data/loader.js`: `loadAppContent(fetchImpl = fetch, baseUrl = ".") -> Promise<{ curriculum, diagnostic, modules, lessonsById, itemIndex, passageIndex }>`
  - `src/ui/dom.js`: `el(tag, attrs, ...children)`, `clear(node)`, `insertAtCursor(inputEl, text)`, `copyToClipboard(text)`
  - `src/ui/exerciseRenderer.js`: `renderExercise(container, item, { passage, submitLabel, onSubmit, initialDraft, initialChecks }) -> { focusPrimary() }`

- [ ] **Step 1: Write failing test `tests/loader.test.js`**

Test `loadAppContent` with a mock `fetchImpl`:
- Fetches `curriculum.json`, `diagnostic.json`, and ONLY modules with `status === "active"` (skips `status: "upcoming"`).
- Indexes all lessons in `lessonsById`, all diagnostic + module items in `itemIndex` (preserving `source`, `lessonId`, `passageId`), and all passages in `passageIndex`.
- Throws a clear Error if any HTTP fetch returns `!res.ok`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/loader.test.js`
Expected: FAIL with missing `src/data/loader.js`.

- [ ] **Step 3: Implement `src/data/loader.js`, `src/ui/dom.js`, `src/ui/exerciseRenderer.js`, `styles/app.css`, and `index.html`**

- `src/data/loader.js`: Resolve paths cleanly relative to `baseUrl`, load active modules concurrently with `Promise.all`, build `lessonsById`, `itemIndex`, `passageIndex`.
- `src/ui/dom.js`: Safe DOM helper (`textContent` by default — never inject raw HTML from untrusted strings), `insertAtCursor` preserving `selectionStart`/`selectionEnd`, clipboard helper with fallback.
- `src/ui/exerciseRenderer.js`:
  - Renders optional passage card (`item.passageId` resolved to `passage`) with distinct Swiss notice/email framing.
  - Renders `prompt` (and optional `cue`), plus collapsed `<details>` or button toggle **"Show English hint"** when `item.hintEn` (or `item.scenarioHintEn` / `item.bulletHintsEn`) exists.
  - `multiple-choice`: radio-styled button list (`>= 44px` tall), submits selection index.
  - `true-false`: two large tap buttons (`Richtig` / `Falsch`), submits boolean.
  - `word-order`: tracks placed tokens by `originalIndex`, displays answer tray with fixed `endPunctuation || "."`, tap bank chip to place, tap tray chip to return, **Clear** button, submits `selectedIndices`.
  - `fill-blank`: splits `sentenceTemplate` on `___`; `mode: "bank"` renders chip selector; `mode: "type"` renders `<input>` + `ä ö ü Ä Ö Ü` cursor-insert bar + Enter-to-submit.
  - `writing-rubric`: shows Swiss `scenario`, 3 `bulletPoints`, optional `paperTip` callout, `<textarea>` + `ä ö ü Ä Ö Ü` bar, live word counter (`X / min–max words`), `"I wrote my draft on paper"` checkbox, **"Reveal Model Answer & Self-Check"** button locked until `isWritingUnlocked(draft, onPaper)` is true, then reveals `modelAnswer` + 4 clickable checklist boxes + submit/continue callback passing `{ draft, checks }`.
- `styles/app.css` & `index.html`: Clean Swiss editorial styling (off-white `#F7F6F2` surface, crisp `#FFFFFF` cards, deep slate `#18222F` text, Swiss crimson `#C42B2B` accents, accessible green/red feedback banners, `>= 44px` tap targets, mobile-first single column `max-width: 680px`).

- [ ] **Step 4: Run tests and syntax check**

Run: `node --test tests/loader.test.js && node --check src/data/loader.js src/ui/dom.js src/ui/exerciseRenderer.js`
Expected: PASS and exit code 0.

- [ ] **Step 5: Commit**

```bash
git add src/data/loader.js src/ui/dom.js src/ui/exerciseRenderer.js styles/app.css index.html tests/loader.test.js
git commit -m "feat: add dynamic content loader, app shell, and exercise renderer"
```

---

### Task 7: Home Dashboard & Day-0 Diagnostic Views

**Files:**
- Create: `src/ui/homeView.js`
- Create: `src/ui/diagnosticView.js`

**Interfaces:**
- Consumes: `storage.js`, `diagnostic.js`, `grading.js`, `dom.js`, `exerciseRenderer.js`.
- Produces:
  - `renderHomeView(container, ctx)`
  - `renderDiagnosticView(container, ctx, { initialView = "intro" } = {})`

- [ ] **Step 1: Implement `src/ui/homeView.js`**

Render:
- Header & dynamic progress bar across active lessons (`completed / totalActive`).
- Primary Next-Action Card: before diagnostic -> **"Start Day-0 Diagnostic (~12 min)"** + secondary **"Skip to Module 1"** button; after diagnostic -> **"Continue: [Next Lesson] (~10 min)"** + 4 diagnostic bucket pills (`A1 Core`, `A2 Bridge`, `Swiss Reading`, `Writing X/4`) + **"View Results / Retake"** button.
- Practice Mistakes Card when `getUnresolvedMistakes(ctx.state).length > 0`.
- Curriculum list: Day-0 Diagnostic row, active Module 1 lessons (`m1-l1`..`m1-l5`) showing completion status, first-try `%`, and `"Recommended"` badge derived via `buildResultFromSavedDiagnostic`, plus Modules 2–6 read-only upcoming cards (*"Coming in Pass 2 — tailored after your diagnostic"*).
- Utility Footer: **Sync Progress (Export / Import)** modal using `encodeSyncCode` / `decodeSyncCode` (displaying inline validation error if invalid, updating & saving state only when `ok === true`) and **Reset Progress** modal with confirmation.

- [ ] **Step 2: Implement `src/ui/diagnosticView.js`**

Support 3 internal modes (`intro`, `run`, `results`):
- `intro`: low-pressure framing card + "Start Diagnostic" button + back to Home.
- `run`: straight-through 19-step flow (18 auto-scored items + 1 writing task) with progress bar (`Step X of 19`), advancing directly to the next step on submit (no mid-test feedback banner or retry loop). On step 19 (`writingTask`), once unlocked and checked against the 4-point rubric, clicking **"Finish & See Results"** runs `scoreDiagnostic`, `recordDiagnosticResult`, `addMistakes`, and `saveState`, then shows `results`.
- `results`: reconstructs `DiagnosticResult` via `buildResultFromSavedDiagnostic` when opened from Home (`initialView: "results"`) or uses the fresh `scoreDiagnostic` result, displaying 3 bucket progress bars + tier badges (`Strong`, `Brush up`, `Focus here`), separate `X / 4 checks` writing badge, Personalized Action Plan (priority Module 1 lesson links + Pass 2 module preview), collapsible Answer Review (toggle Missed / All with 1-line explanations), **Copy Diagnostic Summary** button (`formatDiagnosticSummary` + copied toast), and primary CTA to the top-recommended Module 1 lesson (or Home).

- [ ] **Step 3: Verify syntax**

Run: `node --check src/ui/homeView.js src/ui/diagnosticView.js`
Expected: Exit code 0 with no syntax errors.

- [ ] **Step 4: Commit**

```bash
git add src/ui/homeView.js src/ui/diagnosticView.js
git commit -m "feat: add home dashboard and Day-0 diagnostic views"
```

---

### Task 8: 4-Stage Lesson Runner, Practice Mistakes View, Main Router & Full Verification

**Files:**
- Create: `src/ui/lessonView.js`
- Create: `src/ui/mistakesView.js`
- Create: `src/main.js`

**Interfaces:**
- Consumes: `loader.js`, `storage.js`, `session.js`, `grading.js`, `dom.js`, `exerciseRenderer.js`, `homeView.js`, `diagnosticView.js`.
- Produces:
  - `renderLessonView(container, ctx, lessonId)`
  - `renderMistakesView(container, ctx)`
  - `src/main.js` bootstrapper & screen router.

- [ ] **Step 1: Implement `src/ui/lessonView.js`**

Build the 4-stage 10-minute runner:
- Top bar: lesson title, stage progress pill (`Rule · Quick Check · Drill · Transfer`), **"Review Rule"** button opening Stage 1's theory card in a dismissible drawer/modal without resetting drill state, and **Exit** button (confirms before discarding an unfinished lesson).
- **Stage 1 (Theory):** Concise summary, Swiss examples with highlight badges, KDE/fide Exam Trap box, **"Start Quick Check"** button (captures `startedAt = Date.now()`).
- **Stage 2 (Quick Check):** `createDrillSession(lesson.quickCheck, { enableRetry: false })`; instant green/red banner + 1-line explanation; logs `firstAttemptMiss` items for `addMistakes`.
- **Stage 3 (Active Drill):** `createDrillSession(lesson.activeDrill, { enableRetry: true, maxRetryMisses: 2 })`; displays **"Retry Round · X left"** badge once in retry mode; enforces `mustAcknowledgeReveal` banner showing the exact answer + rule cue + **"I've got it — Continue"** button on 2nd retry miss; logs `firstAttemptMiss` items for `addMistakes`.
- **Stage 4 (Micro-Transfer):** Runs `lesson.microTransfer` (`enableRetry: false`, instant explanation + Mistake Bank log on miss for L1–L4, or `writing-rubric` with `paperTip` for L5).
- **Summary Screen:** Saves lesson via `recordLessonResult` + `addMistakes` + `saveState`, displays first-try accuracy `%`, retry items cleared, elapsed time (`Xm Ys`), Mistake Bank count added, and **"Next Lesson"** / **"Back to Home"** CTA.

- [ ] **Step 2: Implement `src/ui/mistakesView.js` and `src/main.js`**

- `mistakesView.js`: builds queue via `buildPracticeQueue(ctx.state, ctx.content.itemIndex, 8)`; runs `createDrillSession(items, { enableRetry: true, maxRetryMisses: 2 })`; calls `resolveMistake` + `saveState` whenever `firstAttemptHit` is true; shows empty-state celebration if Mistake Bank is clear.
- `main.js`: loads `loadAppContent()` + `loadState(window.localStorage)`, manages `{ state, content, navigate(route, params) }`, and displays an actionable offline/local-server hint if `fetch` fails (e.g., opened over `file://`).

- [ ] **Step 3: Run full automated test suite, syntax checks, and static HTTP smoke test**

Run:
1. `npm test` — Expected: all tests in `tests/*.test.js` pass (`0` failures).
2. `node --check src/main.js src/core/*.js src/data/*.js src/ui/*.js` — Expected: exit code `0`.
3. Verify local static serving over HTTP:
   ```bash
   python3 -m http.server 8123 &
   SERVER_PID=$!
   trap "kill $SERVER_PID 2>/dev/null || true" EXIT
   sleep 1
   curl -sf http://localhost:8123/ > /dev/null && \
   curl -sf http://localhost:8123/styles/app.css > /dev/null && \
   curl -sf http://localhost:8123/src/main.js > /dev/null && \
   curl -sf http://localhost:8123/content/curriculum.json > /dev/null && \
   curl -sf http://localhost:8123/content/diagnostic.json > /dev/null && \
   curl -sf http://localhost:8123/content/module-01.json > /dev/null && \
   echo "HTTP_SMOKE_OK"
   kill $SERVER_PID 2>/dev/null || true
   trap - EXIT
   ```
   Expected: prints `HTTP_SMOKE_OK` with exit code `0`.

- [ ] **Step 4: Commit**

```bash
git add src/ui/lessonView.js src/ui/mistakesView.js src/main.js
git commit -m "feat: add lesson runner, mistake practice view, and app router"
```
