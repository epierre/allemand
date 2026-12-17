import test from "node:test";
import assert from "node:assert/strict";
import {
  getBucketTier,
  scoreDiagnostic,
  buildResultFromSavedDiagnostic,
  buildRecommendations,
  formatDiagnosticSummary
} from "../src/core/diagnostic.js";

const CURRICULUM_FIXTURE = {
  buckets: {
    "a1-core": { label: "A1 Sentence Core" },
    "a2-bridge": { label: "A1→A2 Bridge" },
    "swiss-reading": { label: "Swiss Reading" }
  },
  skillTags: {
    "verb-position-2": {
      label: "Verb in Position 2",
      bucket: "a1-core",
      recommendedLessonId: "m1-l1",
      pass2Module: null
    },
    "present-tense-separable": {
      label: "Present Tense & Separable Verbs",
      bucket: "a1-core",
      recommendedLessonId: "m1-l2",
      pass2Module: null
    },
    "questions-negation": {
      label: "Questions & Negation",
      bucket: "a1-core",
      recommendedLessonId: "m1-l3",
      pass2Module: null
    },
    "modal-verbs": {
      label: "Modal Verbs & Satzklammer",
      bucket: "a2-bridge",
      recommendedLessonId: "m1-l4",
      pass2Module: null
    },
    perfekt: {
      label: "Perfekt (Past Tense)",
      bucket: "a2-bridge",
      recommendedLessonId: null,
      pass2Module: "module-02"
    },
    "subordinate-clauses": {
      label: "Subordinate Clauses",
      bucket: "a2-bridge",
      recommendedLessonId: null,
      pass2Module: "module-02"
    },
    "cases-prepositions": {
      label: "Cases & Prepositions",
      bucket: "a2-bridge",
      recommendedLessonId: null,
      pass2Module: "module-03"
    },
    "swiss-reading-a1": {
      label: "Swiss Reading (A1)",
      bucket: "swiss-reading",
      recommendedLessonId: "m1-l5",
      pass2Module: "module-04"
    },
    "swiss-reading-a2": {
      label: "Swiss Reading (A2)",
      bucket: "swiss-reading",
      recommendedLessonId: null,
      pass2Module: "module-04"
    },
    "writing-message": {
      label: "A2 Short Message",
      bucket: "a2-writing",
      recommendedLessonId: "m1-l5",
      pass2Module: "module-05"
    }
  },
  modules: [
    {
      id: "module-01",
      title: "Module 1 — Sentence Skeleton",
      status: "active",
      lessons: [
        { id: "m1-l1", title: "Verb in Position 2" },
        { id: "m1-l2", title: "Present Tense & Separable Verbs" },
        { id: "m1-l3", title: "Questions & Negation" },
        { id: "m1-l4", title: "Modal Verbs & Satzklammer" },
        { id: "m1-l5", title: "Module 1 Check" }
      ]
    },
    { id: "module-02", title: "Module 2 — Past & Connectors", status: "upcoming" },
    { id: "module-03", title: "Module 3 — Cases & Prepositions", status: "upcoming" },
    { id: "module-04", title: "Module 4 — Swiss Reading Strategies", status: "upcoming" },
    { id: "module-05", title: "Module 5 — A2 Writing Formula", status: "upcoming" }
  ]
};

const DIAGNOSTIC_FIXTURE = {
  items: [
    // a1-core (6 items)
    {
      id: "d-01",
      type: "word-order",
      skillTag: "verb-position-2",
      prompt: "Order the sentence starting with 'Am Montag'.",
      tokens: ["am Montag", "ich", "arbeite", "in Zürich"],
      acceptedOrders: [["am Montag", "arbeite", "ich", "in Zürich"]],
      explanation: "Verb goes in Position 2 after a time phrase."
    },
    {
      id: "d-02",
      type: "fill-blank",
      skillTag: "verb-position-2",
      prompt: "Complete the sentence.",
      sentenceTemplate: "Morgen ___ wir mit der S16.",
      mode: "type",
      acceptedAnswers: ["fahren"],
      explanation: "Conjugated verb stays in Position 2."
    },
    {
      id: "d-03",
      type: "fill-blank",
      skillTag: "present-tense-separable",
      prompt: "Complete the separable verb.",
      sentenceTemplate: "Der Bus ___ um 08:15 Uhr ab.",
      mode: "bank",
      bank: ["fährt", "fahre"],
      acceptedAnswers: ["fährt"],
      explanation: "abfahren -> er/sie/es fährt ... ab."
    },
    {
      id: "d-04",
      type: "multiple-choice",
      skillTag: "present-tense-separable",
      prompt: "Choose the right prefix.",
      choices: ["ein", "an"],
      correctIndex: 1,
      explanation: "sich anmelden = to register."
    },
    {
      id: "d-05",
      type: "multiple-choice",
      skillTag: "questions-negation",
      prompt: "Negate the noun.",
      choices: ["nicht Zeit", "keine Zeit"],
      correctIndex: 1,
      explanation: "Use kein before nouns."
    },
    {
      id: "d-06",
      type: "fill-blank",
      skillTag: "questions-negation",
      prompt: "Polite question pronoun.",
      sentenceTemplate: "Wohnen ___ in Zollikon?",
      mode: "type",
      acceptedAnswers: ["Sie"],
      caseSensitive: true,
      explanation: "Polite Sie is always capitalized."
    },
    // a2-bridge (6 items)
    {
      id: "d-07",
      type: "multiple-choice",
      skillTag: "modal-verbs",
      prompt: "Complete with modal verb.",
      choices: ["kann schwimmen", "kann schwimme"],
      correctIndex: 0,
      explanation: "Modal in Position 2 + infinitive at end."
    },
    {
      id: "d-08",
      type: "multiple-choice",
      skillTag: "modal-verbs",
      prompt: "Choose the right modal form.",
      choices: ["muss", "musst"],
      correctIndex: 0,
      explanation: "ich muss (no -t ending)."
    },
    {
      id: "d-09",
      type: "multiple-choice",
      skillTag: "perfekt",
      prompt: "Past tense with sein.",
      choices: ["bin gefahren", "habe gefahren"],
      correctIndex: 0,
      explanation: "fahren uses sein in Perfekt."
    },
    {
      id: "d-10",
      type: "multiple-choice",
      skillTag: "perfekt",
      prompt: "Past participle.",
      choices: ["gearbeitet", "gearbeit"],
      correctIndex: 0,
      explanation: "arbeiten -> gearbeitet."
    },
    {
      id: "d-11",
      type: "multiple-choice",
      skillTag: "subordinate-clauses",
      prompt: "Word order after weil.",
      choices: ["weil ich müde bin", "weil ich bin müde"],
      correctIndex: 0,
      explanation: "weil sends the conjugated verb to the end."
    },
    {
      id: "d-12",
      type: "multiple-choice",
      skillTag: "cases-prepositions",
      prompt: "Preposition mit + Dativ.",
      choices: ["mit dem Bus", "mit den Bus"],
      correctIndex: 0,
      explanation: "mit always takes Dativ (dem Bus)."
    },
    // swiss-reading (6 items)
    {
      id: "d-13",
      type: "true-false",
      skillTag: "swiss-reading-a1",
      passageId: "p-haus",
      prompt: "Am Sonntag darf man waschen.",
      correct: false,
      explanation: "Sonntag: Waschen verboten."
    },
    {
      id: "d-14",
      type: "multiple-choice",
      skillTag: "swiss-reading-a1",
      passageId: "p-haus",
      prompt: "Wann öffnet die Waschküche?",
      choices: ["07:00 Uhr", "09:00 Uhr"],
      correctIndex: 0,
      explanation: "Montag bis Samstag: 07:00 - 21:00 Uhr."
    },
    {
      id: "d-15",
      type: "true-false",
      skillTag: "swiss-reading-a1",
      passageId: "p-haus",
      prompt: "Man muss den Filter reinigen.",
      correct: true,
      explanation: "Bitte Filter nach dem Waschen reinigen."
    },
    {
      id: "d-16",
      type: "multiple-choice",
      skillTag: "swiss-reading-a2",
      passageId: "p-gemeinde",
      prompt: "Wo meldet man den Zügeltermin?",
      choices: ["Einwohnerkontrolle", "Post"],
      correctIndex: 0,
      explanation: "Einwohnerkontrolle Zollikon handles address changes."
    },
    {
      id: "d-17",
      type: "true-false",
      skillTag: "swiss-reading-a2",
      passageId: "p-gemeinde",
      prompt: "Am Mittwoch ist bis 18:30 offen.",
      correct: true,
      explanation: "Mittwoch: bis 18:30 Uhr geöffnet."
    },
    {
      id: "d-18",
      type: "multiple-choice",
      skillTag: "swiss-reading-a2",
      passageId: "p-gemeinde",
      prompt: "Welcher Bus fährt zum Gemeindehaus?",
      choices: ["Bus 910", "Bus 31"],
      correctIndex: 0,
      explanation: "Bus 910 stops at Gemeindehaus."
    }
  ],
  writingTask: {
    id: "d-writing",
    type: "writing-rubric",
    skillTag: "writing-message",
    scenario: "Schreiben Sie der Arztpraxis Zollikon.",
    bulletPoints: ["Termin verschieben", "neuer Tag", "Rückruf"],
    modelAnswer: "Grüezi Frau Keller...",
    checklist: [
      { id: "bullets", label: "All 3 bullet points" },
      { id: "greeting", label: "Greeting & sign-off" },
      { id: "verbPos", label: "Verb in Position 2" },
      { id: "spelling", label: "Clear Swiss spelling" }
    ]
  }
};

test("getBucketTier maps 80% / 50% thresholds and zero totals accurately", () => {
  assert.equal(getBucketTier(6, 6), "strong");
  assert.equal(getBucketTier(5, 6), "strong");
  assert.equal(getBucketTier(4, 5), "strong");
  assert.equal(getBucketTier(4, 6), "brush-up");
  assert.equal(getBucketTier(3, 6), "brush-up");
  assert.equal(getBucketTier(2, 6), "focus");
  assert.equal(getBucketTier(0, 6), "focus");
  assert.equal(getBucketTier(0, 0), "focus");
});

test("scoreDiagnostic computes buckets independently of writing, tracks misses, and ranks recommendations", () => {
  const responses = {
    // a1-core: 4/6 (miss both verb-position-2 items -> 2 misses for m1-l1)
    "d-01": [0, 1, 2, 3], // wrong word-order indices
    "d-02": "fahre", // wrong fill-blank
    "d-03": "fährt",
    "d-04": 1,
    "d-05": 1,
    "d-06": "Sie",
    // a2-bridge: 2/6 (miss 1 modal-verbs -> m1-l4, 2 perfekt -> module-02, 1 subordinate-clauses -> module-02)
    "d-07": 1, // wrong modal-verbs
    "d-08": 0,
    "d-09": 1, // wrong perfekt
    "d-10": 1, // wrong perfekt
    "d-11": 1, // wrong subordinate-clauses
    "d-12": 0,
    // swiss-reading: 5/6 (miss 1 swiss-reading-a2 -> module-04)
    "d-13": false,
    "d-14": 0,
    "d-15": true,
    "d-16": 0,
    "d-17": false, // wrong true-false
    "d-18": 0
  };
  const writingDraft = "Grüezi, ich möchte meinen Termin am Freitag verschieben.";
  const writingChecks = { bullets: true, greeting: true, verbPos: false, spelling: true };

  const result = scoreDiagnostic(
    DIAGNOSTIC_FIXTURE,
    CURRICULUM_FIXTURE,
    responses,
    writingDraft,
    writingChecks
  );

  assert.deepEqual(result.bucketScores, {
    "a1-core": { correct: 4, total: 6 },
    "a2-bridge": { correct: 2, total: 6 },
    "swiss-reading": { correct: 5, total: 6 }
  });
  assert.deepEqual(result.bucketTiers, {
    "a1-core": "brush-up",
    "a2-bridge": "focus",
    "swiss-reading": "strong"
  });
  assert.deepEqual(result.writingScore, { checked: 3, total: 4 });
  assert.equal(result.writingDraft, writingDraft);
  assert.deepEqual(result.writingChecks, writingChecks);

  assert.deepEqual(result.skillMissCounts, {
    "verb-position-2": 2,
    "modal-verbs": 1,
    perfekt: 2,
    "subordinate-clauses": 1,
    "swiss-reading-a2": 1
  });
  assert.deepEqual(result.missedEntries, [
    { itemId: "d-01", source: "diagnostic", skillTag: "verb-position-2" },
    { itemId: "d-02", source: "diagnostic", skillTag: "verb-position-2" },
    { itemId: "d-07", source: "diagnostic", skillTag: "modal-verbs" },
    { itemId: "d-09", source: "diagnostic", skillTag: "perfekt" },
    { itemId: "d-10", source: "diagnostic", skillTag: "perfekt" },
    { itemId: "d-11", source: "diagnostic", skillTag: "subordinate-clauses" },
    { itemId: "d-17", source: "diagnostic", skillTag: "swiss-reading-a2" }
  ]);

  assert.deepEqual(result.recommendations.module1Lessons, [
    { lessonId: "m1-l1", title: "Verb in Position 2", skillTag: "verb-position-2", missCount: 2 },
    { lessonId: "m1-l4", title: "Modal Verbs & Satzklammer", skillTag: "modal-verbs", missCount: 1 }
  ]);
  assert.deepEqual(result.recommendations.pass2Modules, [
    {
      moduleId: "module-02",
      title: "Module 2 — Past & Connectors",
      skillTags: ["perfekt", "subordinate-clauses"]
    },
    {
      moduleId: "module-04",
      title: "Module 4 — Swiss Reading Strategies",
      skillTags: ["swiss-reading-a2"]
    }
  ]);

  assert.equal(result.reviewItems.length, 18);
  const woReview = result.reviewItems.find((r) => r.itemId === "d-01");
  assert.equal(woReview.correct, false);
  assert.deepEqual(woReview.userAnswer, [0, 1, 2, 3]);
  assert.equal(woReview.userAnswerDisplay, "am Montag ich arbeite in Zürich");
  assert.equal(woReview.expectedDisplay, "Am Montag arbeite ich in Zürich.");

  const tfReview = result.reviewItems.find((r) => r.itemId === "d-17");
  assert.equal(tfReview.userAnswerDisplay, "Falsch");
  assert.equal(tfReview.expectedDisplay, "Richtig");

  const mcReview = result.reviewItems.find((r) => r.itemId === "d-07");
  assert.equal(mcReview.userAnswerDisplay, "kann schwimme");
  assert.equal(mcReview.expectedDisplay, "kann schwimmen");

  const fbReview = result.reviewItems.find((r) => r.itemId === "d-02");
  assert.equal(fbReview.userAnswerDisplay, "fahre");
  assert.equal(fbReview.expectedDisplay, "fahren");
});

test("buildRecommendations handles ties deterministically and aggregates shared lesson targets", () => {
  const recs = buildRecommendations(
    {
      "modal-verbs": 1,
      "verb-position-2": 1,
      "swiss-reading-a1": 1,
      "writing-message": 1
    },
    CURRICULUM_FIXTURE
  );

  // m1-l5 gets 2 misses (swiss-reading-a1 + writing-message), then m1-l1 before m1-l4 on tie
  assert.deepEqual(recs.module1Lessons, [
    { lessonId: "m1-l5", title: "Module 1 Check", skillTag: "swiss-reading-a1", missCount: 2 },
    { lessonId: "m1-l1", title: "Verb in Position 2", skillTag: "verb-position-2", missCount: 1 },
    { lessonId: "m1-l4", title: "Modal Verbs & Satzklammer", skillTag: "modal-verbs", missCount: 1 }
  ]);
  assert.deepEqual(recs.pass2Modules, [
    { moduleId: "module-04", title: "Module 4 — Swiss Reading Strategies", skillTags: ["swiss-reading-a1"] },
    { moduleId: "module-05", title: "Module 5 — A2 Writing Formula", skillTags: ["writing-message"] }
  ]);
});

test("buildResultFromSavedDiagnostic reconstructs identical tiers, recommendations, and reviewItems", () => {
  const responses = {
    "d-01": [0, 2, 1, 3],
    "d-02": "fahren",
    "d-03": "fahre",
    "d-04": 1,
    "d-05": 0,
    "d-06": "Sie",
    "d-07": 0,
    "d-08": 0,
    "d-09": 0,
    "d-10": 0,
    "d-11": 0,
    "d-12": 0,
    "d-13": false,
    "d-14": 0,
    "d-15": true,
    "d-16": 0,
    "d-17": true,
    "d-18": null
  };
  const writingDraft = "Grüezi Frau Keller, kann ich am Dienstag kommen?";
  const writingChecks = { bullets: true, greeting: true, verbPos: true, spelling: false };

  const fresh = scoreDiagnostic(
    DIAGNOSTIC_FIXTURE,
    CURRICULUM_FIXTURE,
    responses,
    writingDraft,
    writingChecks
  );

  const savedDiagnostic = {
    completedAt: "2026-12-17T12:30:00Z",
    answers: fresh.answers,
    bucketScores: fresh.bucketScores,
    writingDraft: fresh.writingDraft,
    writingChecks: fresh.writingChecks
  };

  const reconstructed = buildResultFromSavedDiagnostic(
    savedDiagnostic,
    DIAGNOSTIC_FIXTURE,
    CURRICULUM_FIXTURE
  );

  assert.deepEqual(reconstructed.bucketScores, fresh.bucketScores);
  assert.deepEqual(reconstructed.bucketTiers, fresh.bucketTiers);
  assert.deepEqual(reconstructed.writingScore, fresh.writingScore);
  assert.deepEqual(reconstructed.skillMissCounts, fresh.skillMissCounts);
  assert.deepEqual(reconstructed.missedEntries, fresh.missedEntries);
  assert.deepEqual(reconstructed.recommendations, fresh.recommendations);
  assert.deepEqual(reconstructed.reviewItems, fresh.reviewItems);

  const unanswered = reconstructed.reviewItems.find((r) => r.itemId === "d-18");
  assert.equal(unanswered.correct, false);
  assert.equal(unanswered.userAnswerDisplay, "—");

  assert.equal(buildResultFromSavedDiagnostic(null, DIAGNOSTIC_FIXTURE, CURRICULUM_FIXTURE), null);
});

test("formatDiagnosticSummary outputs bucket ratios, tiers, writing score, missed skills, lessons, and draft", () => {
  const result = scoreDiagnostic(
    DIAGNOSTIC_FIXTURE,
    CURRICULUM_FIXTURE,
    {
      "d-01": [0, 1, 2, 3],
      "d-02": "fahren",
      "d-03": "fährt",
      "d-04": 1,
      "d-05": 1,
      "d-06": "Sie",
      "d-07": 0,
      "d-08": 0,
      "d-09": 1,
      "d-10": 0,
      "d-11": 0,
      "d-12": 0,
      "d-13": false,
      "d-14": 0,
      "d-15": true,
      "d-16": 0,
      "d-17": true,
      "d-18": 0
    },
    "Grüezi, ich möchte meinen Termin verschieben.",
    { bullets: true, greeting: true, verbPos: true, spelling: false }
  );

  const summary = formatDiagnosticSummary(result, CURRICULUM_FIXTURE);
  assert.match(summary, /5\/6/);
  assert.match(summary, /6\/6/);
  assert.match(summary, /Strong/i);
  assert.match(summary, /3\/4/);
  assert.match(summary, /verb-position-2/);
  assert.match(summary, /perfekt/);
  assert.match(summary, /m1-l1/);
  assert.match(summary, /Verb in Position 2/);
  assert.match(summary, /Grüezi, ich möchte meinen Termin verschieben\./);
});
