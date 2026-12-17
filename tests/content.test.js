import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateContentBundle } from "../src/core/contentSchema.js";
import { countWords, gradeItem } from "../src/core/grading.js";
import { scoreDiagnostic } from "../src/core/diagnostic.js";

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function makeValidCurriculum() {
  return {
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
        bucket: null,
        recommendedLessonId: "m1-l5",
        pass2Module: "module-05"
      }
    },
    modules: [
      {
        id: "module-01",
        title: "Module 1 — Sentence Skeleton",
        description: "A1 sentence structure repair.",
        status: "active",
        dataPath: "content/module-01.json",
        lessons: [
          { id: "m1-l1", title: "Verb in Position 2" },
          { id: "m1-l2", title: "Present Tense & Separable Verbs" },
          { id: "m1-l3", title: "Questions & Negation" },
          { id: "m1-l4", title: "Modal Verbs & Satzklammer" },
          { id: "m1-l5", title: "Module 1 Check" }
        ]
      },
      {
        id: "module-02",
        title: "Module 2 — Past & Connectors",
        description: "Perfekt and subordinate clauses.",
        status: "upcoming"
      },
      {
        id: "module-03",
        title: "Module 3 — Cases & Prepositions",
        description: "Cases and everyday prepositions.",
        status: "upcoming"
      },
      {
        id: "module-04",
        title: "Module 4 — Swiss Reading Strategies",
        description: "Selective reading strategies.",
        status: "upcoming"
      },
      {
        id: "module-05",
        title: "Module 5 — A2 Writing Formula",
        description: "Short messages and templates.",
        status: "upcoming"
      }
    ]
  };
}

function makeValidDiagnostic() {
  return {
    id: "day-0-diagnostic",
    title: "Day-0 Diagnostic",
    passages: [
      {
        id: "p-haus",
        title: "Waschküche Zollikon",
        format: "notice",
        body: "Montag bis Samstag: 07:00 – 21:00 Uhr. Sonntag: Waschen verboten."
      },
      {
        id: "p-gemeinde",
        title: "Gemeinde Zollikon",
        format: "notice",
        body: "Einwohnerkontrolle Zollikon: Bus 910 bis Gemeindehaus."
      }
    ],
    items: [
      {
        id: "d-01",
        type: "word-order",
        skillTag: "verb-position-2",
        prompt: "Arrange the sentence.",
        cue: "Start with 'Am Montag'",
        tokens: ["am Montag", "ich", "arbeite", "in Zollikon"],
        acceptedOrders: [["am Montag", "arbeite", "ich", "in Zollikon"]],
        explanation: "Verb stays in Position 2."
      },
      {
        id: "d-02",
        type: "fill-blank",
        skillTag: "verb-position-2",
        prompt: "Fill in the verb.",
        sentenceTemplate: "Heute ___ wir nach Zürich.",
        mode: "type",
        acceptedAnswers: ["fahren"],
        explanation: "Verb stays in Position 2."
      },
      {
        id: "d-03",
        type: "fill-blank",
        skillTag: "present-tense-separable",
        prompt: "Choose the verb.",
        sentenceTemplate: "Der Bus ___ um 08:15 Uhr ab.",
        mode: "bank",
        bank: ["fährt", "fahre"],
        acceptedAnswers: ["fährt"],
        explanation: "er/sie/es fährt ab."
      },
      {
        id: "d-04",
        type: "multiple-choice",
        skillTag: "present-tense-separable",
        prompt: "Pick the right prefix.",
        choices: ["an", "ein"],
        correctIndex: 0,
        explanation: "sich anmelden."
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
        prompt: "Polite pronoun.",
        sentenceTemplate: "Wohnen ___ in Zollikon?",
        mode: "type",
        acceptedAnswers: ["Sie"],
        caseSensitive: true,
        explanation: "Polite Sie is capitalized."
      },
      {
        id: "d-07",
        type: "multiple-choice",
        skillTag: "modal-verbs",
        prompt: "Modal verb.",
        choices: ["kann schwimmen", "kann schwimme"],
        correctIndex: 0,
        explanation: "Infinitive at end."
      },
      {
        id: "d-08",
        type: "multiple-choice",
        skillTag: "modal-verbs",
        prompt: "Form of müssen.",
        choices: ["muss", "musst"],
        correctIndex: 0,
        explanation: "ich muss."
      },
      {
        id: "d-09",
        type: "multiple-choice",
        skillTag: "perfekt",
        prompt: "Auxiliary verb.",
        choices: ["bin gefahren", "habe gefahren"],
        correctIndex: 0,
        explanation: "fahren uses sein."
      },
      {
        id: "d-10",
        type: "multiple-choice",
        skillTag: "perfekt",
        prompt: "Participle.",
        choices: ["gearbeitet", "gearbeit"],
        correctIndex: 0,
        explanation: "arbeiten -> gearbeitet."
      },
      {
        id: "d-11",
        type: "multiple-choice",
        skillTag: "subordinate-clauses",
        prompt: "Word order with weil.",
        choices: ["weil ich müde bin", "weil ich bin müde"],
        correctIndex: 0,
        explanation: "Verb goes to the end."
      },
      {
        id: "d-12",
        type: "multiple-choice",
        skillTag: "cases-prepositions",
        prompt: "Dativ with mit.",
        choices: ["mit dem Bus", "mit den Bus"],
        correctIndex: 0,
        explanation: "mit + Dativ."
      },
      {
        id: "d-13",
        type: "true-false",
        skillTag: "swiss-reading-a1",
        passageId: "p-haus",
        prompt: "Am Sonntag darf man waschen.",
        hintEn: "Can you wash on Sunday?",
        correct: false,
        explanation: "Sonntag: Waschen verboten."
      },
      {
        id: "d-14",
        type: "multiple-choice",
        skillTag: "swiss-reading-a1",
        passageId: "p-haus",
        prompt: "Wann öffnet die Waschküche?",
        hintEn: "When does it open?",
        choices: ["07:00 Uhr", "09:00 Uhr"],
        correctIndex: 0,
        explanation: "07:00 – 21:00 Uhr."
      },
      {
        id: "d-15",
        type: "true-false",
        skillTag: "swiss-reading-a1",
        passageId: "p-haus",
        prompt: "Von Montag bis Samstag kann man waschen.",
        hintEn: "Can you wash Monday to Saturday?",
        correct: true,
        explanation: "Montag bis Samstag."
      },
      {
        id: "d-16",
        type: "multiple-choice",
        skillTag: "swiss-reading-a2",
        passageId: "p-gemeinde",
        prompt: "Welcher Bus fährt zum Gemeindehaus?",
        hintEn: "Which bus goes there?",
        choices: ["Bus 910", "Bus 31"],
        correctIndex: 0,
        explanation: "Bus 910."
      },
      {
        id: "d-17",
        type: "true-false",
        skillTag: "swiss-reading-a2",
        passageId: "p-gemeinde",
        prompt: "Der Bus 910 hält beim Gemeindehaus.",
        hintEn: "Does bus 910 stop at Gemeindehaus?",
        correct: true,
        explanation: "Bus 910 bis Gemeindehaus."
      },
      {
        id: "d-18",
        type: "multiple-choice",
        skillTag: "swiss-reading-a2",
        passageId: "p-gemeinde",
        prompt: "Welches Amt steht im Text?",
        hintEn: "Which office is mentioned?",
        choices: ["Einwohnerkontrolle", "Steueramt"],
        correctIndex: 0,
        explanation: "Einwohnerkontrolle Zollikon."
      }
    ],
    writingTask: {
      id: "d-writing",
      type: "writing-rubric",
      skillTag: "writing-message",
      scenario: "Schreiben Sie der Arztpraxis Zollikon.",
      scenarioHintEn: "Write to the doctor's office in Zollikon.",
      bulletPoints: ["Warum Sie schreiben", "Neuer Termin", "Bitte um Rückruf"],
      bulletHintsEn: ["Why you are writing", "New appointment", "Ask for a callback"],
      targetWords: { min: 25, max: 40 },
      paperTip: false,
      modelAnswer: "Grüezi Frau Keller, ich muss am Donnerstag arbeiten. Kann ich am Freitag um 15:00 Uhr kommen? Bitte rufen Sie mich kurz an. Freundliche Grüsse Alex Meier",
      checklist: [
        { id: "bullets", label: "All 3 bullet points" },
        { id: "greeting", label: "Greeting & sign-off" },
        { id: "verbPos", label: "Verb in Position 2" },
        { id: "spelling", label: "Clear Swiss spelling" }
      ]
    }
  };
}

function makeValidModule01() {
  const makeLesson = (id, title, skillTag) => ({
    id,
    title,
    theory: {
      summary: "Keep the conjugated verb in Position 2 in standard statements and after time phrases.",
      examples: [
        { de: "Am Montag fahre ich mit dem Bus.", en: "On Monday I take the bus.", highlight: "fahre" }
      ],
      examTrap: "Do not leave the subject before the verb after a time expression."
    },
    quickCheck: [
      {
        id: `${id}-qc1`,
        type: "true-false",
        skillTag,
        prompt: "The conjugated verb stays in Position 2.",
        correct: true,
        explanation: "Always Position 2 in statements."
      }
    ],
    activeDrill: [
      {
        id: `${id}-ad1`,
        type: "fill-blank",
        skillTag,
        prompt: "Complete the verb.",
        sentenceTemplate: "Morgen ___ ich in Zürich.",
        mode: "bank",
        bank: ["arbeite", "arbeiten"],
        acceptedAnswers: ["arbeite"],
        explanation: "ich arbeite."
      }
    ],
    microTransfer: [
      {
        id: `${id}-mt1`,
        type: "word-order",
        skillTag,
        prompt: "Build the sentence.",
        cue: "Start with 'Heute'",
        tokens: ["heute", "fahre", "ich", "nach Zollikon"],
        acceptedOrders: [["heute", "fahre", "ich", "nach Zollikon"]],
        explanation: "Heute fahre ich nach Zollikon."
      }
    ]
  });

  return {
    id: "module-01",
    title: "Module 1 — Sentence Skeleton",
    lessons: [
      makeLesson("m1-l1", "Verb in Position 2", "verb-position-2"),
      makeLesson("m1-l2", "Present Tense & Separable Verbs", "present-tense-separable"),
      makeLesson("m1-l3", "Questions & Negation", "questions-negation"),
      makeLesson("m1-l4", "Modal Verbs & Satzklammer", "modal-verbs"),
      makeLesson("m1-l5", "Module 1 Check", "swiss-reading-a1")
    ]
  };
}

test("validateContentBundle accepts a valid curriculum, diagnostic, and active module bundle", () => {
  const result = validateContentBundle({
    curriculum: makeValidCurriculum(),
    diagnostic: makeValidDiagnostic(),
    modules: [makeValidModule01()]
  });
  assert.deepEqual(result, { ok: true, errors: [] });
});

test("validateContentBundle rejects any ß or ẞ in Swiss Standard German fields", () => {
  const cases = [
    ["passages[].body", (d) => { d.passages[0].body = "Große Waschküche."; }],
    ["passages[].title", (d) => { d.passages[0].title = "Straße Zollikon"; }],
    ["choices", (d) => { d.items[3].choices[0] = "groß"; }],
    ["reading prompt", (d) => { d.items[12].prompt = "Darf man draußen waschen?"; }],
    ["word-order tokens", (d) => {
      d.items[0].tokens = ["am Montag", "ich", "heiße", "Alex"];
      d.items[0].acceptedOrders = [["am Montag", "heiße", "ich", "Alex"]];
    }],
    ["word-order acceptedOrders", (d) => {
      d.items[0].acceptedOrders = [["am Montag", "arbeite", "ich", "draußen"]];
    }],
    ["fill-blank sentenceTemplate", (d) => { d.items[1].sentenceTemplate = "Heute ___ wir draußen."; }],
    ["fill-blank bank", (d) => { d.items[2].bank.push("heißt"); }],
    ["fill-blank acceptedAnswers", (d) => { d.items[1].acceptedAnswers = ["heißen"]; }],
    ["writing scenario", (d) => { d.writingTask.scenario = "Schreiben Sie an die Straße 5."; }],
    ["writing bulletPoints", (d) => { d.writingTask.bulletPoints[0] = "Grüße senden"; }],
    ["writing modelAnswer", (d) => { d.writingTask.modelAnswer = "Mit freundlichen Grüßen"; }]
  ];

  for (const [label, mutate] of cases) {
    const diagnostic = makeValidDiagnostic();
    mutate(diagnostic);
    const result = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic, modules: [] });
    assert.equal(result.ok, false, `Expected ${label} with ß to be rejected`);
    assert.ok(result.errors.length > 0, `Expected errors for ${label}`);
  }

  // Also test uppercase ẞ and theory.examples in module
  const mod = makeValidModule01();
  mod.lessons[0].theory.examples[0].de = "GROSSE STRASSE ẞ";
  const modRes = validateContentBundle({
    curriculum: makeValidCurriculum(),
    diagnostic: makeValidDiagnostic(),
    modules: [mod]
  });
  assert.equal(modRes.ok, false);
  assert.ok(modRes.errors.some((e) => /ß|ẞ|Swiss/i.test(e)));
});

test("validateContentBundle rejects duplicate item IDs across diagnostic and modules", () => {
  const diagnostic = makeValidDiagnostic();
  const duplicateDiag = clone(diagnostic);
  duplicateDiag.items[1].id = "d-01";
  const res1 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: duplicateDiag });
  assert.equal(res1.ok, false);
  assert.ok(res1.errors.some((e) => /duplicate/i.test(e)));

  const mod = makeValidModule01();
  mod.lessons[0].quickCheck[0].id = "d-01";
  const res2 = validateContentBundle({
    curriculum: makeValidCurriculum(),
    diagnostic,
    modules: [mod]
  });
  assert.equal(res2.ok, false);
  assert.ok(res2.errors.some((e) => /duplicate/i.test(e)));
});

test("validateContentBundle rejects unknown skillTag and missing passageId", () => {
  const dUnknownTag = makeValidDiagnostic();
  dUnknownTag.items[0].skillTag = "nonexistent-skill";
  const r1 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dUnknownTag });
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => /skillTag/i.test(e)));

  const dMissingPassage = makeValidDiagnostic();
  dMissingPassage.items[12].passageId = "p-missing";
  const r2 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dMissingPassage });
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => /passageId/i.test(e)));
});

test("validateContentBundle rejects word-order trailing punctuation and mismatched acceptedOrders multiset", () => {
  const dPunct = makeValidDiagnostic();
  dPunct.items[0].tokens = ["am Montag", "ich", "arbeite", "in Zollikon."];
  dPunct.items[0].acceptedOrders = [["am Montag", "arbeite", "ich", "in Zollikon."]];
  const r1 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dPunct });
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => /punctuation/i.test(e)));

  const dMismatch = makeValidDiagnostic();
  dMismatch.items[0].acceptedOrders = [["am Montag", "arbeite", "ich", "heute"]];
  const r2 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dMismatch });
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => /acceptedOrders|multiset|tokens/i.test(e)));

  const dDupMismatch = makeValidDiagnostic();
  dDupMismatch.items[0].tokens = ["ich", "und", "du", "und", "er"];
  dDupMismatch.items[0].acceptedOrders = [["ich", "und", "du", "er", "er"]];
  const r3 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dDupMismatch });
  assert.equal(r3.ok, false);
});

test("validateContentBundle rejects fill-blank without ___ or bank mode lacking accepted answer", () => {
  const dNoBlank = makeValidDiagnostic();
  dNoBlank.items[1].sentenceTemplate = "Heute fahren wir nach Zürich.";
  const r1 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dNoBlank });
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some((e) => /___/.test(e)));

  const dTwoBlanks = makeValidDiagnostic();
  dTwoBlanks.items[1].sentenceTemplate = "Heute ___ wir ___ Zürich.";
  const rTwo = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dTwoBlanks });
  assert.equal(rTwo.ok, false);
  assert.ok(rTwo.errors.some((e) => /___/.test(e)));

  const dMissingBankAnswer = makeValidDiagnostic();
  dMissingBankAnswer.items[2].bank = ["fahre", "fahren"];
  const r2 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dMissingBankAnswer });
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some((e) => /bank/i.test(e)));
});

test("validateContentBundle rejects undeclared module lessons and invalid endPunctuation", () => {
  const mod = makeValidModule01();
  mod.lessons[0].id = "m1-l99";
  const rMod = validateContentBundle({
    curriculum: makeValidCurriculum(),
    diagnostic: makeValidDiagnostic(),
    modules: [mod]
  });
  assert.equal(rMod.ok, false);
  assert.ok(rMod.errors.some((e) => /m1-l99|m1-l1/i.test(e)));

  const dBadPunct = makeValidDiagnostic();
  dBadPunct.items[0].endPunctuation = 123;
  const rPunct = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dBadPunct });
  assert.equal(rPunct.ok, false);
  assert.ok(rPunct.errors.some((e) => /endPunctuation/i.test(e)));
});

test("validateContentBundle rejects theory summary > 120 words", () => {
  const mod = makeValidModule01();
  mod.lessons[0].theory.summary = Array.from({ length: 121 }, (_, i) => `word${i}`).join(" ");
  const res = validateContentBundle({
    curriculum: makeValidCurriculum(),
    diagnostic: makeValidDiagnostic(),
    modules: [mod]
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /120|words/i.test(e)));
});

test("validateContentBundle rejects diagnostic with wrong bucket counts, <2 passages, or missing writingTask", () => {
  const dWrongBucket = makeValidDiagnostic();
  dWrongBucket.items[0].skillTag = "modal-verbs"; // turns a1-core into 5 and a2-bridge into 7
  const r1 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dWrongBucket });
  assert.equal(r1.ok, false);

  const dOnePassageUsed = makeValidDiagnostic();
  dOnePassageUsed.items[15].passageId = "p-haus";
  dOnePassageUsed.items[16].passageId = "p-haus";
  dOnePassageUsed.items[17].passageId = "p-haus";
  const r2 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dOnePassageUsed });
  assert.equal(r2.ok, false);

  const dNoWriting = makeValidDiagnostic();
  delete dNoWriting.writingTask;
  const r3 = validateContentBundle({ curriculum: makeValidCurriculum(), diagnostic: dNoWriting });
  assert.equal(r3.ok, false);
});

test("actual content/curriculum.json and content/diagnostic.json pass schema and pedagogical checks", async () => {
  const curriculum = JSON.parse(await readFile(new URL("../content/curriculum.json", import.meta.url), "utf8"));
  const diagnostic = JSON.parse(await readFile(new URL("../content/diagnostic.json", import.meta.url), "utf8"));

  const validation = validateContentBundle({ curriculum, diagnostic, modules: [] });
  assert.deepEqual(validation, { ok: true, errors: [] });

  // Curriculum metadata expectations
  assert.deepEqual(Object.keys(curriculum.buckets), ["a1-core", "a2-bridge", "swiss-reading"]);
  assert.equal(curriculum.skillTags["writing-message"].bucket, null);
  assert.equal(curriculum.modules.length, 6);
  assert.equal(curriculum.modules[0].status, "active");
  assert.equal(curriculum.modules[0].dataPath, "content/module-01.json");
  assert.deepEqual(
    curriculum.modules[0].lessons.map((l) => l.id),
    ["m1-l1", "m1-l2", "m1-l3", "m1-l4", "m1-l5"]
  );
  for (let i = 1; i < 6; i++) {
    assert.equal(curriculum.modules[i].status, "upcoming");
    assert.ok(curriculum.modules[i].description?.length > 10);
  }

  // Diagnostic pedagogical expectations
  assert.equal(diagnostic.passages.length, 2);
  assert.equal(diagnostic.items.length, 18);

  const readingItems = diagnostic.items.filter((item) => Boolean(item.passageId));
  assert.equal(readingItems.length, 6);
  for (const item of readingItems) {
    assert.equal(typeof item.hintEn, "string");
    assert.ok(item.hintEn.trim().length > 0, `Missing hintEn on ${item.id}`);
  }

  // Word-order items must self-grade correctly with their acceptedOrders and avoid capitalized movable pronouns
  for (const item of diagnostic.items.filter((i) => i.type === "word-order")) {
    for (const order of item.acceptedOrders) {
      assert.equal(gradeItem(item, order).correct, true, `${item.id} acceptedOrder failed gradeItem`);
    }
    for (const token of item.tokens) {
      assert.equal(/^(Ich|Wir|Du|Er|Es|Man|Ihr|Am|Im|Um|Heute|Morgen)\b/.test(token), false, `Capitalization leak in ${item.id}: ${token}`);
    }
  }

  // Writing task checks
  const wt = diagnostic.writingTask;
  assert.equal(wt.type, "writing-rubric");
  assert.equal(wt.skillTag, "writing-message");
  assert.equal(wt.paperTip, false);
  assert.deepEqual(wt.targetWords, { min: 25, max: 40 });
  assert.equal(wt.bulletPoints.length, 3);
  assert.equal(wt.bulletHintsEn.length, 3);
  assert.ok(wt.scenarioHintEn.trim().length > 0);
  assert.deepEqual(
    wt.checklist.map((c) => c.id),
    ["bullets", "greeting", "verbPos", "spelling"]
  );
  const modelWords = countWords(wt.modelAnswer);
  assert.ok(
    modelWords >= wt.targetWords.min && modelWords <= wt.targetWords.max,
    `Expected modelAnswer between ${wt.targetWords.min} and ${wt.targetWords.max} words, got ${modelWords}`
  );

  // Integration check with scoreDiagnostic
  const perfectResponses = {};
  for (const item of diagnostic.items) {
    if (item.type === "multiple-choice") perfectResponses[item.id] = item.correctIndex;
    else if (item.type === "true-false") perfectResponses[item.id] = item.correct;
    else if (item.type === "word-order") perfectResponses[item.id] = item.acceptedOrders[0];
    else if (item.type === "fill-blank") perfectResponses[item.id] = item.acceptedAnswers[0];
  }
  const scored = scoreDiagnostic(
    diagnostic,
    curriculum,
    perfectResponses,
    wt.modelAnswer,
    { bullets: true, greeting: true, verbPos: true, spelling: true }
  );
  assert.deepEqual(scored.bucketScores, {
    "a1-core": { correct: 6, total: 6 },
    "a2-bridge": { correct: 6, total: 6 },
    "swiss-reading": { correct: 6, total: 6 }
  });
  assert.deepEqual(scored.writingScore, { checked: 4, total: 4 });
  assert.equal(scored.missedEntries.length, 0);
});

test("actual content/module-01.json passes schema and Spec Section 7 pedagogical checks", async () => {
  const curriculum = JSON.parse(await readFile(new URL("../content/curriculum.json", import.meta.url), "utf8"));
  const diagnostic = JSON.parse(await readFile(new URL("../content/diagnostic.json", import.meta.url), "utf8"));
  const rawModule01 = await readFile(new URL("../content/module-01.json", import.meta.url), "utf8");
  const module01 = JSON.parse(rawModule01);

  assert.equal(/[ßẞ]/u.test(rawModule01), false, "content/module-01.json must contain zero ß/ẞ");

  const validation = validateContentBundle({ curriculum, diagnostic, modules: [module01] });
  assert.deepEqual(validation, { ok: true, errors: [] });

  assert.equal(module01.id, "module-01");
  assert.ok(module01.title.trim().length > 0);
  assert.deepEqual(
    module01.lessons.map((l) => l.id),
    ["m1-l1", "m1-l2", "m1-l3", "m1-l4", "m1-l5"]
  );
  assert.deepEqual(
    module01.lessons.map((l) => l.title),
    curriculum.modules[0].lessons.map((l) => l.title)
  );

  const expectedCounts = {
    "m1-l1": { quickCheck: 2, activeDrill: 5, microTransfer: 2 },
    "m1-l2": { quickCheck: 3, activeDrill: 5, microTransfer: 2 },
    "m1-l3": { quickCheck: 3, activeDrill: 5, microTransfer: 2 },
    "m1-l4": { quickCheck: 3, activeDrill: 5, microTransfer: 2 },
    "m1-l5": { quickCheck: 2, activeDrill: 5, microTransfer: 1 }
  };

  const expectedSkillTags = {
    "m1-l1": "verb-position-2",
    "m1-l2": "present-tense-separable",
    "m1-l3": "questions-negation",
    "m1-l4": "modal-verbs"
  };

  const m1GrammarTags = new Set([
    "verb-position-2",
    "present-tense-separable",
    "questions-negation",
    "modal-verbs"
  ]);

  const capitalizedLeakRegex = /^(Ich|Wir|Du|Er|Es|Man|Ihr|Am|Im|Um|Heute|Morgen|Wann|Wo|Wie|Warum|Was|Wer|Darf|Kann|Muss|Will|Möchte|Fährt|Wohnt|Kommt|Kauft|Meldet|Bringt|Arbeitet|Haben|Sind|Trinke|Fahre|Gehe|Mache)\b/;

  for (const lesson of module01.lessons) {
    const counts = expectedCounts[lesson.id];
    assert.equal(lesson.quickCheck.length, counts.quickCheck, `${lesson.id} quickCheck count`);
    assert.equal(lesson.activeDrill.length, counts.activeDrill, `${lesson.id} activeDrill count`);
    assert.equal(lesson.microTransfer.length, counts.microTransfer, `${lesson.id} microTransfer count`);

    // Theory checks
    const summaryWords = countWords(lesson.theory.summary);
    assert.ok(summaryWords > 0 && summaryWords <= 120, `${lesson.id} theory summary words: ${summaryWords}`);
    assert.ok(
      lesson.theory.examples.length >= 2 && lesson.theory.examples.length <= 3,
      `${lesson.id} theory examples count`
    );
    for (const ex of lesson.theory.examples) {
      assert.ok(ex.de.trim().length > 0, `${lesson.id} example missing de`);
      assert.ok(ex.en.trim().length > 0, `${lesson.id} example missing en`);
      assert.ok(typeof ex.highlight === "string" && ex.highlight.trim().length > 0, `${lesson.id} example missing highlight`);
    }
    assert.ok(lesson.theory.examTrap.trim().length > 0, `${lesson.id} missing examTrap`);

    const allItems = [...lesson.quickCheck, ...lesson.activeDrill, ...lesson.microTransfer];
    if (expectedSkillTags[lesson.id]) {
      for (const item of allItems) {
        assert.equal(item.skillTag, expectedSkillTags[lesson.id], `${item.id} skillTag`);
      }
    }

    // Check auto-graded items self-grade cleanly
    for (const item of allItems) {
      assert.ok(item.id.startsWith(`${lesson.id}-`), `${item.id} should be prefixed with ${lesson.id}-`);
      if (item.type === "multiple-choice") {
        assert.equal(gradeItem(item, item.correctIndex).correct, true, `${item.id} correctIndex failed gradeItem`);
      } else if (item.type === "true-false") {
        assert.equal(gradeItem(item, item.correct).correct, true, `${item.id} correct failed gradeItem`);
      } else if (item.type === "fill-blank") {
        for (const ans of item.acceptedAnswers) {
          assert.equal(gradeItem(item, ans).correct, true, `${item.id} acceptedAnswer '${ans}' failed gradeItem`);
        }
      } else if (item.type === "word-order") {
        for (const order of item.acceptedOrders) {
          assert.equal(gradeItem(item, order).correct, true, `${item.id} acceptedOrder failed gradeItem`);

          // Also verify index-based submission matching exerciseRenderer behavior
          const remaining = item.tokens.map((token, idx) => ({ token, idx }));
          const indexOrder = order.map((targetToken) => {
            const pos = remaining.findIndex((entry) => entry.token === targetToken);
            assert.notEqual(pos, -1, `${item.id} token '${targetToken}' missing from tokens`);
            return remaining.splice(pos, 1)[0].idx;
          });
          assert.equal(gradeItem(item, indexOrder).correct, true, `${item.id} indexOrder failed gradeItem`);
        }
        for (const token of item.tokens) {
          assert.equal(capitalizedLeakRegex.test(token), false, `Capitalization leak in ${item.id}: ${token}`);
        }
      }
    }
  }

  // L1 specifics: word-order and fill-blank in activeDrill
  const l1 = module01.lessons[0];
  assert.ok(l1.activeDrill.some((i) => i.type === "word-order" && Boolean(i.cue)), "m1-l1 needs word-order with cue");
  assert.ok(l1.activeDrill.some((i) => i.type === "fill-blank" && i.mode === "bank"), "m1-l1 needs fill-blank bank");
  assert.ok(l1.activeDrill.some((i) => i.type === "fill-blank" && i.mode === "type"), "m1-l1 needs fill-blank type");

  // L3 specifics: polite Sie capitalization enforcement
  const l3 = module01.lessons[2];
  const l3Items = [...l3.quickCheck, ...l3.activeDrill, ...l3.microTransfer];
  const sieCaseItem = l3Items.find(
    (i) => i.type === "fill-blank" && i.caseSensitive === true && i.acceptedAnswers.includes("Sie")
  );
  assert.ok(sieCaseItem, "m1-l3 must include a caseSensitive: true item testing polite Sie");
  assert.equal(gradeItem(sieCaseItem, "sie").correct, false, "m1-l3 polite Sie item must reject lowercase 'sie'");

  // L5 specifics: recap + 2 grammar QC + 2 grammar AD + 3 reading AD + 1 writing-rubric MT
  const l5 = module01.lessons[4];
  assert.ok(Array.isArray(l5.passages) && l5.passages.length >= 1, "m1-l5 must include at least 1 passage");
  const l5PassageIds = new Set(l5.passages.map((p) => p.id));

  for (const qc of l5.quickCheck) {
    assert.ok(m1GrammarTags.has(qc.skillTag), `m1-l5 quickCheck ${qc.id} must use Module 1 grammar skillTag`);
  }

  const l5GrammarDrills = l5.activeDrill.filter((i) => m1GrammarTags.has(i.skillTag));
  const l5ReadingDrills = l5.activeDrill.filter((i) => i.skillTag === "swiss-reading-a1");
  assert.equal(l5GrammarDrills.length, 2, "m1-l5 activeDrill must have 2 mixed grammar items");
  assert.equal(l5ReadingDrills.length, 3, "m1-l5 activeDrill must have 3 swiss-reading-a1 items");
  for (const rItem of l5ReadingDrills) {
    assert.ok(l5PassageIds.has(rItem.passageId), `${rItem.id} must reference a passage in m1-l5`);
    assert.equal(typeof rItem.hintEn, "string");
    assert.ok(rItem.hintEn.trim().length > 0, `${rItem.id} must include hintEn`);
  }

  const l5Writing = l5.microTransfer[0];
  assert.equal(l5Writing.type, "writing-rubric");
  assert.equal(l5Writing.skillTag, "writing-message");
  assert.equal(l5Writing.paperTip, true);
  assert.deepEqual(l5Writing.targetWords, { min: 30, max: 40 });
  assert.ok(l5Writing.scenarioHintEn.trim().length > 0);
  assert.equal(l5Writing.bulletPoints.length, 3);
  assert.equal(l5Writing.bulletHintsEn.length, 3);
  assert.deepEqual(
    l5Writing.checklist.map((c) => c.id),
    ["bullets", "greeting", "verbPos", "spelling"]
  );
  const l5ModelWords = countWords(l5Writing.modelAnswer);
  assert.ok(
    l5ModelWords >= 30 && l5ModelWords <= 40,
    `m1-l5 modelAnswer must be 30–40 words, got ${l5ModelWords}`
  );
});
