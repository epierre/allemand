# Design Spec: Zollikon (ZH) Citizenship A2 Reading & Writing Study App

**Date:** 2026-12-17  
**Target Exam:** Canton Zürich KDE (*Kantonaler Deutschtest für die Einbürgerung*) / fide — **A2 Reading & Writing** (*Lesen & Schreiben*)  
**Location Context:** Zollikon, Canton Zürich, Switzerland

---

## 1. Intent & Why

An adult learner living in Zollikon is preparing for the German language exams required for Swiss citizenship. They already attend a regular German class where **B1 oral (speaking and listening)** is practiced with a teacher, so this self-study program focuses strictly on Canton Zürich's written requirement: **A2 Reading & Writing**.

The student is currently around **A1** (some everyday vocabulary, shaky grammar) and has **~10 minutes per day** available on a **phone or laptop**. Standard A1/A2 textbooks move too slowly, contain too much theory, and do not mirror Swiss everyday contexts or the KDE/fide exam format.

**Goal:** Deliver a focused, mobile-first static web app that starts with a **Day-0 Diagnostic mini-exam** to pinpoint actual grammar/reading/writing bottlenecks, followed by **10-minute daily lessons** built around a tight self-correction loop (short rule → instant-feedback check → active drill with automatic mistake retry → micro-transfer).

**Pass 1 Scope (Decided):** Build the complete reusable web app + the **Day-0 Diagnostic** + **Module 1 (5 daily lessons — A1 Sentence Skeleton)** first. This lets the student take the diagnostic and complete a week of real 10-minute phone/laptop sessions before Modules 2–6 are authored in Pass 2 using their actual diagnostic gaps.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Pinpoint starting gaps on Day 0:** A ~12–15 minute graded diagnostic (A1 ramping to A2) maps strengths and weaknesses across sentence structure, A2 bridge grammar, Swiss everyday reading, and short message writing.
- **Fit cleanly into 10 minutes/day:** Every daily lesson follows a predictable 4-stage cadence (`~2 min theory → ~2 min quick check → ~4 min active drill → ~2 min micro-transfer`) with a visible progress indicator.
- **Fast feedback loop:** Every auto-scored item gives immediate green/red feedback and a 1-line "why" explanation; items missed during the main drill automatically return in a Retry Round at the end of the drill and are saved to a Mistake Bank for later review.
- **Authentic Swiss Standard German (*Schweizer Hochdeutsch*):** All German texts, examples, and exercises use `ss` (no `ß`), Swiss vocabulary (*Velo*, *Zügeltermin*, *Einwohnerkontrolle*, *Waschküche*, ZVV/SBB), and realistic Zollikon/Zürich situations.
- **Great phone ergonomics + full laptop support:** Mobile-first touch targets (≥44px), tap-to-place word tiles (no drag-and-drop), quick-insert `ä ö ü` / `Ä Ö Ü` buttons on text inputs, and desktop keyboard support (`Enter` to submit).
- **Content-driven architecture:** Lessons and diagnostics live in clean JSON files (`content/*.json`) decoupled from app logic; Pass 1 renders active modules dynamically from `content/curriculum.json` so standard 4-stage lesson modules (Modules 2–5) can drop in during Pass 2 via JSON alone, while specialized Module 6 exam modes and extra exam formats extend the app cleanly in Pass 2.

### Non-Goals
- **B1 Oral (Speaking & Listening):** Handled separately with the student's teacher; no audio recording, TTS, or oral drills in Pass 1.
- **Canton Zürich *Grundkenntnistest* (GKT):** The 350-question civics exam is excluded for now so the 10-minute budget stays dedicated to reading and writing.
- **Backend infrastructure or AI grading:** No server, login/accounts, database, or paid LLM API calls. Writing tasks rely on guided self-checking against a Swiss model answer and a 4-point exam rubric.
- **Authoring Modules 2–6 and building Module 6 special modes in Pass 1:** Modules 2–6 are shown as an upcoming roadmap in the UI and specified at curriculum level here. Standard 4-stage modules (Modules 2–5) are designed to drop into Pass 1's lesson engine via JSON; Module 6's specialized features (timed KDE/fide simulations, dynamic Mistake Clinic, multi-attempt diagnostic retake comparison) and extra exam-only item formats (`Formular ausfüllen` form-filling and `Zuordnung` matching) are deferred to Pass 2 app extensions alongside Modules 4–6.

### Anti-Goals
- **Grammar walls:** Theory cards must stay concise and jargon-light (≤120 words).
- **Honor-system flashcards:** Never allow peeking at answers before attempting an item, and never drop missed items without forcing an immediate or end-of-drill retry.
- **Clunky mobile UX:** No HTML5 drag-and-drop word sorting, tiny tap targets, or inputs that penalize Swiss `ss` vs. `ß`.
- **Intimidating Day-0 baseline:** The diagnostic ramps from foundational A1 to A2 rather than opening with dense A2 texts.
- **Germany-specific German:** No `ß` in prompts or model answers, and no non-Swiss terms like *Bürgeramt* or *Fahrrad* where *Einwohnerkontrolle* / *Velo* are natural.

---

## 3. Constraints & Technical Architecture

### Delivery & Runtime (Agent Call)
- **Zero-build static site:** Vanilla HTML5, CSS, and browser ES modules (`<script type="module">`) with `index.html` at the repository root, ready for direct deployment on GitHub Pages and local preview over any static HTTP server (e.g., `python3 -m http.server`). Opening directly via `file://` is not required (since ES modules and `fetch` require HTTP).
- **No external runtime dependencies:** No npm runtime packages, CDNs, fonts that require network access to function, or build tools. System UI sans-serif font stack ensures offline/fast rendering on iOS, Android, and desktop.

### Language & German Text Handling (User Decision + Agent Calls)
- **Hybrid exercise language rule (User Decision):**
  - **English:** Navigation, UI controls, theory cards, 1-line error explanations, rubrics, and grammar drill task instructions (`prompt`/`cue` on `word-order`, `fill-blank`, and standalone grammar `multiple-choice`/`true-false`), so A1 drills isolate grammar rather than instruction comprehension.
  - **Swiss Standard German (`ss`, no `ß`) + tap-to-reveal English hint:** Reading passages, reading comprehension questions/statements/choices (`multiple-choice` and `true-false` referencing a `passageId`), and writing scenarios + required bullet points (*Leitpunkte*) are written in **Swiss Standard German** to build familiarity with authentic KDE/fide prompts, paired with an optional collapsed **"Show English hint"** toggle so an A1 learner is never blocked by an unfamiliar instruction word. Model answers and German examples are always in Swiss Standard German.
- **Answer normalization for typed German (`fill-blank`, Agent Call):**
  - Replace `ß` → `ss` on both user input and accepted answers so a German keyboard user is never marked wrong while the app consistently models Swiss `ss`.
  - Collapse repeated internal whitespace and trim leading/trailing whitespace and trailing sentence punctuation (`.`, `!`, `?`) unless an item explicitly disables punctuation trimming.
  - Compare case-insensitively by default unless an item sets `"caseSensitive": true` (used when testing noun capitalization or polite `Sie` vs. `sie`).
- **Umlaut helper bar (Agent Call):** Every text input and writing textarea displays tap buttons for `ä`, `ö`, `ü`, `Ä`, `Ö`, `Ü` that insert the character at the current cursor position, preventing friction on non-German phone/laptop keyboards.

### Persistence & Cross-Device Sync (Agent Call)
- **Browser storage:** Store a versioned JSON state object (`version: 1`) in `localStorage` under a dedicated namespace key (`kde_a2_study_v1`).
- **Cross-device sync code:** Provide an **Export / Import Progress Code** modal accessible from the Home screen. Encoding uses UTF-8 safe base64 (`TextEncoder`/`TextDecoder` + base64) so German umlauts inside saved writing drafts encode cleanly. Import validates schema/version before overwriting state and reports invalid codes safely without data loss.
- **Diagnostic export for Pass 2 tailoring:** On the Diagnostic Results screen, provide a **Copy Diagnostic Summary** button that copies a plain-text report (bucket scores, missed `skillTag`s, and the student's mini-writing draft + rubric checks) to the clipboard so it can be shared back to tailor Modules 2–6.

### Automated Testing (Agent Call)
- Use Node.js built-in test runner (`node --test`, targeting Node 20+) with zero external test dependencies.
- Pure logic modules (text normalization, exercise grading, diagnostic scoring & recommendation mapping, Stage 3 retry queue, Mistake Bank management, progress store & UTF-8 base64 sync codec) must have no DOM dependencies so they are unit-tested directly.
- Include a content integrity test verifying all JSON files under `content/` parse cleanly, use unique IDs, reference valid `skillTag`s and `passageId`s, have valid answer indices/accepted variants, and contain zero `ß` characters in German content.

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **1. Mobile-first static web app** | Static HTML/CSS/JS app backed by JSON lesson files; instant grading, retry loop, diagnostic scoring, and writing rubrics in the browser. | Higher initial build than Markdown; requires copy/paste sync code to move progress between phone and laptop; writing uses self-check rubric rather than live AI grading. | **Selected** — gives the tightest 10-min feedback loop on both phone and laptop with zero install or backend. |
| **2. Structured Markdown lesson pack** | Numbered `.md` files with collapsible `<details>` answer toggles. | Zero code to maintain and easy to print/handwrite, but loose feedback loop (easy to peek early), no auto-scored diagnostic, and awkward mobile word-order practice. | Rejected |
| **3. Anki deck + writing sheets** | Spaced-repetition deck for grammar/vocab paired with Markdown writing prompts. | Best native retention/sync, but paid iOS app friction, splits diagnostic/theory/reading/writing across two tools, and fits multi-question reading texts poorly. | Rejected |

---

## 5. User Experience, Screens & Pedagogy

### Screen 1: Home / Dashboard
- **Header & Progress Bar:** App title, concise sub-goal (*Zollikon · KDE / fide A2 Reading & Writing*), and dynamic progress across active lessons loaded from `curriculum.json` (`X / 5` in Pass 1).
- **Primary Next-Action Card:**
  - *Before diagnostic:* Highlights **"Start Day-0 Diagnostic (~12 min)"** with a secondary link **"Skip to Module 1"** so nothing blocks immediate study if preferred.
  - *After diagnostic:* Shows **"Continue: Module 1 · Lesson X (~10 min)"** alongside compact status pills for the 4 diagnostic buckets (`A1 Core`, `A2 Bridge`, `Swiss Reading`, `Writing`) and a **"View Results / Retake"** link.
- **Practice Mistakes Card:** Visible whenever the Mistake Bank has `≥ 1` unresolved item, showing the count (e.g., **"Practice Mistakes (4 items · ~3 min)"**).
- **Curriculum Roadmap:**
  - **Day-0 Diagnostic** (clickable anytime).
  - **Module 1: Sentence Skeleton (A1 Repair)** — Lessons 1–5 with completion badges, first-try score, and "Recommended" tags based on diagnostic results.
  - **Modules 2–6 (Pass 2 Roadmap)** — Visible as read-only upcoming modules (*"Coming in Pass 2 — tailored after your diagnostic"*) so the student sees the full path to the exam.
- **Utility Footer:** **Sync Progress (Export / Import)** button and **Reset Progress** button (requires confirmation).

### Screen 2: Day-0 Diagnostic (~12–15 minutes)
- **Framing Intro:** Explains this is a low-pressure map of what to focus on first (not a pass/fail exam), starting easy (A1) and stepping up to A2.
- **Flow:** Straight-through 19-step progression (18 auto-scored items + 1 guided writing task) with a progress bar and **no mid-test retry loop**, keeping the baseline measurement clean. Answers are locked once submitted and reviewed at the end.
- **Diagnostic Blueprint (4 Buckets):**
  1. **`a1-core` — A1 Sentence Core (6 items):**
     - `verb-position-2` (2 items): Standard S-V-O order and time-first inversion (*Am Montag arbeite ich…*).
     - `present-tense-separable` (2 items): *sein/haben*/regular conjugation and separable verb bracket (*meldet … an*).
     - `questions-negation` (2 items): W-/Yes-No questions and *nicht* vs. *kein*.
  2. **`a2-bridge` — A1→A2 Grammar Bridge (6 items):**
     - `modal-verbs` (2 items): Modal verb conjugation + infinitive at the end (*Satzklammer*).
     - `perfekt` (2 items): Past tense with *haben* vs. *sein* and past participle at the end.
     - `subordinate-clauses` (1 item): Verb-final order after *weil / dass / wenn*.
     - `cases-prepositions` (1 item): High-frequency Swiss/everyday preposition + case (*mit dem Bus*, *für meinen Sohn*).
  3. **`swiss-reading` — Swiss Everyday Reading (6 items across 2 passages):**
     - Passage 1 (A1, `swiss-reading-a1`, 3 items): Apartment stairwell / laundry room notice (*Hausordnung / Waschküche* in Zollikon).
     - Passage 2 (A2, `swiss-reading-a2`, 3 items): Local *Gemeindeverwaltung Zollikon* / ZVV schedule notice.
  4. **`a2-writing` — Mini-Writing Check (1 task, self-scored 0–4):**
     - `writing-message`: Realistic ~30-word message with 3 required bullet points (e.g., emailing a medical practice or landlord in Zollikon to move an appointment), live word counter, and `ä ö ü` buttons.
     - After entering at least 10 words (or toggling *"I wrote this on paper"*), the learner reveals a Swiss model answer and scores themselves on 4 binary rubric checkboxes: (1) all 3 bullet points covered, (2) appropriate greeting & sign-off (*du* or *Sie*), (3) conjugated verb in the right position, (4) clear spelling (incl. Swiss `ss`).
- **Diagnostic Results Screen:**
  - Score bars and tier badges for each auto-scored bucket:
    - `≥ 80%` (5–6/6): **Strong**
    - `50–79%` (3–4/6): **Brush up**
    - `< 50%` (0–2/6): **Focus here**
  - Writing self-check score displayed separately as **`X / 4 checks`** (never folded into the 18-item percentage).
  - **Personalized Action Plan:** Maps any missed items in `verb-position-2`, `present-tense-separable`, `questions-negation`, `modal-verbs`, or `swiss-reading-a1` directly to **Module 1 Lessons 1–5** in priority order, and previews which Pass 2 modules cover `perfekt`, `subordinate-clauses`, `cases-prepositions`, `swiss-reading-a2`, and `writing-message`.
  - **Collapsible Answer Review:** Shows every missed item (and optionally all items) with user answer, correct answer, and 1-line rule explanation.
  - **Copy Diagnostic Summary** button + CTA button to start the top-recommended Module 1 lesson.

### Screen 3: Daily 10-Minute Lesson (4-Stage Flow)
Each lesson has a top bar with lesson title, a **"Review Rule"** toggle button (opens Stage 1 theory in a dismissible drawer/modal at any time during Stages 2–4 without resetting progress), an exit confirmation back to Home, and a stage progress indicator.

1. **Stage 1 — Theory Card (~2 min):**
   - Plain-English explanation (≤120 words) covering exactly one core grammar or exam pattern.
   - 2–3 Swiss-context example sentences with key parts visually highlighted (e.g., bold verb in Position 2).
   - 1 **"KDE / fide Exam Trap"** callout highlighting the mistake A1 learners most often make on the exam.
2. **Stage 2 — Quick Check (~2 min, 2–3 items):**
   - Low-friction `multiple-choice` or `true-false` checks to verify the rule clicked before drilling.
   - Submitting shows an instant green/red banner + 1-line "Why" explanation + "Next" button. First-attempt misses are logged to the persistent **Mistake Bank**.
3. **Stage 3 — Active Drill (~4 min, 5–6 items):**
   - Mix of `word-order`, `fill-blank` (word-bank or typed), and (in L5) `reading` questions.
   - **Automatic Retry Loop:**
     - Any item missed on its first pass is flagged and added both to the **end-of-Stage-3 Retry Round** and to the persistent **Mistake Bank**.
     - During the Retry Round (clearly labeled *"Retry Round · X left"*), missed items repeat until answered correctly.
     - **Anti-stuck guard:** If an item is missed **twice during the Retry Round** (3 total misses in the session), the UI reveals the exact answer and rule cue with an **"I've got it — Continue"** button so the student always finishes within 10 minutes.
4. **Stage 4 — Micro-Transfer / Exit Check (~2 min):**
   - **Lessons 1–4:** 1–2 short active production items (`fill-blank` with `"mode": "type"` or `word-order` with a Swiss cue) transferring the lesson's rule to a realistic Zollikon/Zürich message. Immediate explanation on submit (1 optional inline retry on miss, or answer reveal + Mistake Bank entry).
   - **Lesson 5:** Full guided **30–40 word KDE/fide A2 message** (`writing-rubric`), including an *"Exam tip: try writing your answer on paper first before typing or checking"* prompt (since the real KDE/fide written exam is handwritten). The model answer and 4-point checklist unlock once the student enters ≥10 words or ticks *"I drafted this on paper"*.
5. **Lesson Complete Summary:**
   - Displays first-try accuracy %, retry items cleared, elapsed lesson time (measured locally from Stage 1 start), items added to Mistake Bank, and a primary CTA to the next lesson or Home.

### Screen 4: Practice Mistakes (~3–5 minutes)
- Pulls up to **8 unresolved items** from the student's **Mistake Bank** (resolving item IDs dynamically across `diagnostic.json` and all active modules listed in `curriculum.json`).
- Runs the same instant-feedback + Retry Round drill loop.
- Any item answered **correctly on the first try** in Practice Mistakes is marked **resolved** and removed from the active Mistake Bank.

---

## 6. Data Model & Exercise Types

All curriculum files sit in `content/` and follow explicit JSON contracts.

### File Inventory (Pass 1)
- `content/curriculum.json`: Module metadata (each module declares `id`, `title`, `status: "active" | "upcoming"`, and `dataPath`, e.g. `module-01.json` active with lessons `m1-l1`..`m1-l5` and Modules 2–6 marked `status: "upcoming"`), `skillTag` metadata (`label`, `bucket`, `recommendedLessonId`, `pass2Module`), and bucket definitions.
- `content/diagnostic.json`: Diagnostic metadata, reading `passages[]`, 18 auto-scored `items[]`, and 1 `writingTask` (`writing-rubric`).
- `content/module-01.json`: Module 1 metadata and array of 5 lesson objects (`m1-l1`..`m1-l5`), each containing `theory`, optional `passages[]`, `quickCheck[]`, `activeDrill[]`, and `microTransfer[]`.

### Pass 1 vs. Pass 2 Extensibility Boundary (Agent Call)
- **Pass 1 engine:** Dynamically loads `curriculum.json` and fetches every module with `status: "active"`, resolves Mistake Bank items across `diagnostic.json` and all active modules, and implements the 5 core item types (`multiple-choice`, `true-false`, `word-order`, `fill-blank`, `writing-rubric`). Modules 2–3 (and standard 4-stage lessons in Modules 4–5) plug in via JSON without UI changes.
- **Deferred to Pass 2:** Module 6's timed KDE/fide written exam simulations, dynamic Mistake Clinic assembly, side-by-side Day-0 vs. Retake comparison (`diagnostic.history[]`), and specialized KDE/fide item renderers (`form-fill` / *Formular ausfüllen* and `matching` / *Zuordnung*) will extend the app JS and migrate persisted state cleanly when Pass 2 is built.

### Valid `skillTag` Taxonomy
- **Diagnostic & Module 1:** `verb-position-2` (L1), `present-tense-separable` (L2), `questions-negation` (L3), `modal-verbs` (L4), `swiss-reading-a1` (L5 / Pass 2 M4), `writing-message` (L5 / Pass 2 M5).
- **Diagnostic Pass 2 Preview Tags:** `perfekt` (M2), `subordinate-clauses` (M2), `cases-prepositions` (M3), `swiss-reading-a2` (M4).

### Shared Passage Schema (for Reading Tasks)
Items that reference a reading text link via `passageId` to an entry in the enclosing diagnostic or lesson's `passages[]` array:
```json
{
  "id": "p-hausordnung",
  "title": "Aushang im Treppenhaus · Zollikon",
  "format": "notice",
  "body": "Waschküche im Untergeschoss\nMontag bis Samstag: 07:00 – 21:00 Uhr\nSonntag: Waschen verboten.\nBitte Filter nach dem Waschen reinigen."
}
```
The UI renders the linked passage card cleanly above/beside the item(s) referencing it.

### Exercise Item Contracts (5 Composable Types)
1. **`multiple-choice`**
   - `{ id, type: "multiple-choice", skillTag, passageId?, context?, prompt, hintEn?, choices: string[], correctIndex: number, explanation: string }`
   - When `passageId` is present (reading comprehension), `prompt` and `choices` are in Swiss Standard German and optional `hintEn` provides a plain-English gloss of the question/key terms behind a **"Show English hint"** toggle; standalone grammar items keep `prompt` in English.
2. **`true-false`**
   - `{ id, type: "true-false", skillTag, passageId?, context?, prompt, hintEn?, correct: boolean, explanation: string }`
   - Reading statements (`passageId` present) are in Swiss Standard German with optional `hintEn`; standalone grammar items keep `prompt` in English.
3. **`word-order`**
   - `{ id, type: "word-order", skillTag, prompt, cue?: string, tokens: string[], acceptedOrders: string[][], explanation: string }`
   - **Interaction & Hint-Prevention Rules:**
     - UI tracks selected tiles by original array index (supporting duplicate words safely).
     - Movable word tokens do not carry trailing sentence punctuation (`.`, `?`, `!`); the answer tray displays fixed closing punctuation (`endPunctuation` optional, defaulting to `.`).
     - Sentence-initial capitalization is not baked into movable nouns/pronouns unless always capitalized (e.g., `Ich` appears lowercase `ich` in the bank when movable so position isn't given away; `Sie` polite pronoun stays capitalized). `acceptedOrders` comparison normalizes case unless constrained, while final feedback displays the properly capitalized sentence.
4. **`fill-blank`**
   - `{ id, type: "fill-blank", skillTag, prompt, sentenceTemplate: string, mode: "bank" | "type", bank?: string[], acceptedAnswers: string[], caseSensitive?: boolean, explanation: string }`
   - `sentenceTemplate` uses `___` to mark the single blank to complete.
   - `mode: "bank"` renders tap chips (ideal for phone quick recognition); `mode: "type"` renders a text input + `ä ö ü` helper bar (ideal for active recall/spelling).
5. **`writing-rubric`**
   - `{ id, type: "writing-rubric", skillTag, scenario: string, scenarioHintEn?: string, bulletPoints: string[], bulletHintsEn?: string[], targetWords: { min: number, max: number }, paperTip?: boolean, modelAnswer: string, checklist: { id: string, label: string }[] }`
   - `scenario` and `bulletPoints` (*Leitpunkte*) are written in Swiss Standard German; optional `scenarioHintEn` and `bulletHintsEn` render behind a collapsed **"Show English hint"** toggle so the learner can verify task requirements before writing without unlocking the German model answer.
   - Live word count splits trimmed text on `/\s+/`.
   - Model answer and checklist stay hidden until `wordCount >= 10` OR the student checks `"I wrote my draft on paper"`.

### Persisted State Schema (`localStorage` key `kde_a2_study_v1`)
```json
{
  "version": 1,
  "diagnostic": {
    "completedAt": "2026-12-17T12:30:00Z",
    "answers": { "diag-01": { "correct": true, "userAnswer": "..." } },
    "bucketScores": {
      "a1-core": { "correct": 4, "total": 6 },
      "a2-bridge": { "correct": 2, "total": 6 },
      "swiss-reading": { "correct": 5, "total": 6 }
    },
    "writingDraft": "...",
    "writingChecks": { "bullets": true, "greeting": true, "verbPos": false, "spelling": true }
  },
  "lessons": {
    "m1-l1": {
      "completedAt": "2026-12-17T12:45:00Z",
      "firstTryCorrect": 7,
      "firstTryTotal": 8,
      "durationSec": 490
    }
  },
  "mistakeBank": [
    { "itemId": "diag-03", "source": "diagnostic", "skillTag": "verb-position-2", "resolved": false }
  ]
}
```

---

## 7. Curriculum Specification

### Pass 1 Content: Module 1 — Sentence Skeleton (A1 Repair, 5 Lessons)
Each lesson uses Swiss Standard German (`ss`) and Zollikon/Zürich everyday scenarios:

| Lesson | Topic & Core Rule | Swiss Scenarios & Exam Focus | Structure (10 min) |
|---|---|---|---|
| **L1** | **Verb in Position 2 (*Verbzweitstellung*)** — Subject-first statements and time/place-first inversion (*Am Montag arbeite ich…*). | Commuting in Zürich, Zollikon trash/recycling days, office hours. Trap: putting subject before verb after a time phrase (*~~Am Montag ich arbeite~~*). | 1 Theory · 2 Quick Check · 5 Active Drill (`word-order`, `fill-blank`) · 2 Micro-Transfer |
| **L2** | **Present Tense & Separable Verbs** — Endings (`-e, -st, -t, -en`), *sein/haben*, key stem-changers (*fahren, sprechen, lesen, nehmen*), separable prefixes (*anmelden, abfahren, einkaufen, mitbringen*). | Registering at the *Einwohnerkontrolle* in Zollikon, S-Bahn/bus times, grocery shopping. Trap: forgetting the separated prefix at the very end. | 1 Theory · 3 Quick Check · 5 Active Drill · 2 Micro-Transfer |
| **L3** | **Questions, *Sie* vs. *du*, and *nicht* vs. *kein*** — W-questions, Yes/No verb-first questions, formal *Sie* vs. informal *du*, *kein* for nouns vs. *nicht* for verbs/adjectives. | Asking the Gemeinde/doctor vs. talking to a neighbor; saying what you don't have or can't do. Trap: using *nicht* instead of *kein* before a noun (*nicht Zeit* vs. *keine Zeit*). | 1 Theory · 3 Quick Check · 5 Active Drill · 2 Micro-Transfer |
| **L4** | **Modal Verbs & *Satzklammer*** — *können, müssen, dürfen, möchten, wollen* in Position 2 + infinitive at the end; singular stem vowel shifts (*ich kann, er muss*). | Swiss *Hausordnung* (*Waschküche*, quiet hours), doctor/school excuses. Trap: conjugating the second verb or omitting the end infinitive. | 1 Theory · 3 Quick Check · 5 Active Drill · 2 Micro-Transfer |
| **L5** | **Module 1 Check: Swiss Reading + First A2-Style Message** — Brief synthesis of L1–L4, reading a realistic Zollikon notice (3 Qs), and writing a 30–40 word message using a modal verb + 3 bullet points. | Reading a Zollikon school/building notice; writing a short message to a teacher or landlord (e.g., sick child or appointment change) with paper-draft tip + 4-point rubric. | 1 Recap Card · 2 Quick Check · 5 Active Drill (2 grammar + 3 reading) · 1 Writing Rubric Task |

### Pass 2 Roadmap (Modules 2–6 — Displayed as Upcoming, Authored Later)
- **Module 2 — Past & Connectors (A2 Unlock):** *Perfekt* (*haben/sein*), *war/hatte*, coordinating (*und, aber, denn*), subordinating (*weil, dass, wenn* verb-final).
- **Module 3 — Cases & Prepositions:** *der/die/das* gender signals, *Akkusativ* vs. *Dativ* (*mit, bei, zu, nach, in/an/auf*), time prepositions (*am/im/um*), polite *Sie/Ihnen*.
- **Module 4 — Swiss Reading Strategies (KDE/fide *Lesen*):** Selective scanning across notices, schedules, classifieds, and formal emails; handling unfamiliar Swiss words.
- **Module 5 — A2 Writing Formula (KDE/fide *Schreiben*):** 3–4 bullet-point message templates, polite *Sie* openings/closings, Swiss `ss`, timed handwritten-first practice across absences, appointments, invitations, and complaints.
- **Module 6 — Exam Readiness:** Swiss vocabulary & exam traps, dynamic Mistake Clinic, realistic KDE & fide timed written simulations, and a parallel Diagnostic Retake.

---

## 8. Decisions & Handoff Matrix

| Category | Item | Owner |
|---|---|---|
| **Scope & Exam** | Focus strictly on KDE/fide **A2 Reading & Writing** (no B1 oral, no GKT civics); target A1 learner in Zollikon; start with Day-0 Diagnostic; 10 min/day short theory + self-correcting loop on phone & laptop; build web app + Diagnostic + Module 1 first. | **User** |
| **Hybrid Exercise Language** | English for grammar drill task instructions (`prompt`/`cue`); Swiss Standard German for reading questions/statements and writing scenarios/*Leitpunkte* with an optional tap-to-reveal **"Show English hint"** toggle. | **User** |
| **Pass 1 / Pass 2 Boundary** | Pass 1 loads active modules from `curriculum.json` and supports standard 4-stage lessons (ready for Modules 2–5 JSON drop-in) + 5 core item types; Module 6 timed simulations, retake history comparison, and extra KDE/fide formats (`form-fill`, `matching`) extend the app in Pass 2. | **Agent Call** |
| **Tech Stack** | Zero-build static HTML/CSS/JS ES modules (`index.html` at root for GitHub Pages) + JSON files in `content/`; local preview over HTTP server (no `file://` support needed); `node --test` (Node 20+) for automated logic + content validation tests. | **Agent Call** |
| **UI Language & Normalization** | English UI, theory cards, error explanations, and rubrics; Swiss Standard German (`ss`, no `ß`) examples and model answers; automatic `ß`→`ss` normalization & forgiving whitespace/punctuation grading; `ä ö ü` / `Ä Ö Ü` quick-insert buttons on text inputs. | **Agent Call** |
| **Sync & Reporting** | `localStorage` persistence (`kde_a2_study_v1`) + UTF-8 base64 Export/Import Progress Code + one-tap **Copy Diagnostic Summary** report for Pass 2 tailoring. | **Agent Call** |
| **Pedagogy Mechanics** | 18 auto-scored diagnostic items (3×6 buckets) + 1 separate 0–4 writing task; 80%/50% bucket tiers; index-tracked tap-to-place word tiles without trailing punctuation hints; 2-miss retry cap in Stage 3; Mistake Bank practice view included in Pass 1; paper-draft unlock toggle on Lesson 5 / Diagnostic writing. | **Agent Call** |
| **Open for Builder** | Visual design system (palette, typography, spacing, animations — clean, calm, high-contrast mobile-first aesthetic), internal JS module layout under `src/`, exact wording of individual drill questions within the spec budgets, and test file layout under `tests/`. | **Builder** |
