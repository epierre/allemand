import test from "node:test";
import assert from "node:assert/strict";
import {
  STORAGE_KEY,
  STATE_VERSION,
  createEmptyState,
  loadState,
  saveState,
  resetState,
  recordDiagnosticResult,
  recordLessonResult,
  addMistakes,
  resolveMistake,
  getUnresolvedMistakes,
  encodeSyncCode,
  decodeSyncCode
} from "../src/core/storage.js";

function createMemoryStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    }
  };
}

test("exports expected STORAGE_KEY, STATE_VERSION, and createEmptyState", () => {
  assert.equal(STORAGE_KEY, "kde_a2_study_v1");
  assert.equal(STATE_VERSION, 1);

  const empty1 = createEmptyState();
  const empty2 = createEmptyState();
  assert.deepEqual(empty1, {
    version: 1,
    diagnostic: null,
    lessons: {},
    mistakeBank: []
  });
  assert.notEqual(empty1, empty2);
  assert.notEqual(empty1.lessons, empty2.lessons);
  assert.notEqual(empty1.mistakeBank, empty2.mistakeBank);
});

test("loadState returns empty state when missing, corrupted, wrong version, or invalid shape", () => {
  assert.deepEqual(loadState(null), createEmptyState());
  assert.deepEqual(loadState(createMemoryStorage()), createEmptyState());
  assert.deepEqual(
    loadState({
      getItem() {
        throw new Error("SecurityError");
      }
    }),
    createEmptyState()
  );
  assert.deepEqual(
    loadState(createMemoryStorage({ [STORAGE_KEY]: "{not valid json" })),
    createEmptyState()
  );
  assert.deepEqual(
    loadState(
      createMemoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          version: 2,
          diagnostic: null,
          lessons: {},
          mistakeBank: []
        })
      })
    ),
    createEmptyState()
  );
  assert.deepEqual(
    loadState(
      createMemoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          version: 1,
          diagnostic: null,
          lessons: [],
          mistakeBank: []
        })
      })
    ),
    createEmptyState()
  );
  assert.deepEqual(
    loadState(
      createMemoryStorage({
        [STORAGE_KEY]: JSON.stringify({
          version: 1,
          diagnostic: null,
          lessons: {},
          mistakeBank: [{ itemId: "x" }]
        })
      })
    ),
    createEmptyState()
  );
});

test("saveState, loadState, and resetState persist and clear state cleanly", () => {
  const storage = createMemoryStorage();
  const state = {
    version: 1,
    diagnostic: null,
    lessons: {
      "m1-l1": {
        completedAt: "2026-12-17T12:45:00Z",
        firstTryCorrect: 7,
        firstTryTotal: 8,
        durationSec: 490
      }
    },
    mistakeBank: [
      { itemId: "diag-03", source: "diagnostic", skillTag: "verb-position-2", resolved: false }
    ]
  };

  saveState(storage, state);
  assert.equal(typeof storage.getItem(STORAGE_KEY), "string");
  assert.deepEqual(loadState(storage), state);

  const reset = resetState(storage);
  assert.deepEqual(reset, createEmptyState());
  assert.equal(storage.getItem(STORAGE_KEY), null);
  assert.deepEqual(loadState(storage), createEmptyState());
});

test("recordDiagnosticResult stores immutable copy matching kde_a2_study_v1 schema", () => {
  const initial = createEmptyState();
  const payload = {
    completedAt: "2026-12-17T12:30:00Z",
    answers: { "diag-01": { correct: true, userAnswer: "Am Montag arbeite ich." } },
    bucketScores: {
      "a1-core": { correct: 4, total: 6 },
      "a2-bridge": { correct: 2, total: 6 },
      "swiss-reading": { correct: 5, total: 6 }
    },
    writingDraft: "Grüezi Frau Keller, ich komme morgen.",
    writingChecks: { bullets: true, greeting: true, verbPos: false, spelling: true }
  };

  const next = recordDiagnosticResult(initial, payload);

  assert.equal(initial.diagnostic, null);
  assert.deepEqual(next.diagnostic, payload);

  payload.answers["diag-01"].userAnswer = "mutated";
  payload.bucketScores["a1-core"].correct = 0;
  payload.writingChecks.bullets = false;
  assert.equal(next.diagnostic.answers["diag-01"].userAnswer, "Am Montag arbeite ich.");
  assert.equal(next.diagnostic.bucketScores["a1-core"].correct, 4);
  assert.equal(next.diagnostic.writingChecks.bullets, true);
});

test("recordLessonResult stores immutable lesson stats and preserves existing lessons", () => {
  const s0 = createEmptyState();
  const s1 = recordLessonResult(s0, "m1-l1", {
    completedAt: "2026-12-17T12:45:00Z",
    firstTryCorrect: 7,
    firstTryTotal: 8,
    durationSec: 490
  });
  const s2 = recordLessonResult(s1, "m1-l2", {
    completedAt: "2026-12-17T13:00:00Z",
    firstTryCorrect: 9,
    firstTryTotal: 10,
    durationSec: 520
  });

  assert.deepEqual(s0.lessons, {});
  assert.equal(Object.keys(s1.lessons).length, 1);
  assert.deepEqual(s2.lessons["m1-l1"], {
    completedAt: "2026-12-17T12:45:00Z",
    firstTryCorrect: 7,
    firstTryTotal: 8,
    durationSec: 490
  });
  assert.deepEqual(s2.lessons["m1-l2"], {
    completedAt: "2026-12-17T13:00:00Z",
    firstTryCorrect: 9,
    firstTryTotal: 10,
    durationSec: 520
  });
});

test("addMistakes deduplicates by itemId, re-opens resolved items, and resolveMistake/getUnresolvedMistakes filter cleanly", () => {
  const s0 = createEmptyState();
  const s1 = addMistakes(s0, [
    { itemId: "diag-03", source: "diagnostic", skillTag: "verb-position-2" },
    { itemId: "m1-l1-q2", source: "m1-l1", skillTag: "verb-position-2" },
    { itemId: "diag-03", source: "diagnostic", skillTag: "verb-position-2" }
  ]);

  assert.equal(s0.mistakeBank.length, 0);
  assert.deepEqual(s1.mistakeBank, [
    { itemId: "diag-03", source: "diagnostic", skillTag: "verb-position-2", resolved: false },
    { itemId: "m1-l1-q2", source: "m1-l1", skillTag: "verb-position-2", resolved: false }
  ]);

  const s2 = resolveMistake(s1, "diag-03");
  assert.equal(s1.mistakeBank[0].resolved, false);
  assert.equal(s2.mistakeBank[0].resolved, true);
  assert.deepEqual(resolveMistake(s2, "unknown-id").mistakeBank, s2.mistakeBank);

  const unresolved = getUnresolvedMistakes(s2);
  assert.deepEqual(unresolved, [
    { itemId: "m1-l1-q2", source: "m1-l1", skillTag: "verb-position-2", resolved: false }
  ]);
  unresolved[0].resolved = true;
  assert.equal(s2.mistakeBank[1].resolved, false);

  // Missing diag-03 again re-opens it without creating a duplicate entry
  const s3 = addMistakes(s2, [
    { itemId: "diag-03", source: "diagnostic", skillTag: "verb-position-2" },
    { itemId: "m1-l2-q4", source: "m1-l2", skillTag: "present-tense-separable" }
  ]);
  assert.equal(s2.mistakeBank[0].resolved, true);
  assert.deepEqual(s3.mistakeBank, [
    { itemId: "diag-03", source: "diagnostic", skillTag: "verb-position-2", resolved: false },
    { itemId: "m1-l1-q2", source: "m1-l1", skillTag: "verb-position-2", resolved: false },
    { itemId: "m1-l2-q4", source: "m1-l2", skillTag: "present-tense-separable", resolved: false }
  ]);
  assert.equal(getUnresolvedMistakes(s3).length, 3);
});

test("encodeSyncCode and decodeSyncCode round-trip Swiss umlauts losslessly", () => {
  let state = createEmptyState();
  state = recordDiagnosticResult(state, {
    completedAt: "2026-12-17T12:30:00Z",
    answers: { "diag-01": { correct: true, userAnswer: "Zürich" } },
    bucketScores: {
      "a1-core": { correct: 5, total: 6 },
      "a2-bridge": { correct: 3, total: 6 },
      "swiss-reading": { correct: 6, total: 6 }
    },
    writingDraft: "Grüsse aus Zürich, ä ö ü Ä Ö Ü — Velo und Strasse",
    writingChecks: { bullets: true, greeting: true, verbPos: true, spelling: true }
  });
  state = recordLessonResult(state, "m1-l1", {
    completedAt: "2026-12-17T12:45:00Z",
    firstTryCorrect: 8,
    firstTryTotal: 8,
    durationSec: 410
  });
  state = addMistakes(state, [
    { itemId: "diag-04", source: "diagnostic", skillTag: "modal-verbs" }
  ]);

  const code = encodeSyncCode(state);
  assert.equal(typeof code, "string");
  assert.ok(code.length > 0);

  const decoded = decodeSyncCode(code);
  assert.equal(decoded.ok, true);
  assert.deepEqual(decoded.state, state);
  assert.equal(
    decoded.state.diagnostic.writingDraft,
    "Grüsse aus Zürich, ä ö ü Ä Ö Ü — Velo und Strasse"
  );
});

test("decodeSyncCode rejects empty, malformed base64, non-JSON, wrong version, and invalid shapes", () => {
  const toBase64 = (str) => {
    const bytes = new TextEncoder().encode(str);
    return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  };

  const validCode = encodeSyncCode(createEmptyState());
  const truncatedCode = validCode.slice(0, Math.max(1, validCode.length - 5));
  const truncatedAlignedCode = validCode.slice(0, Math.max(4, validCode.length - 4));
  const invalidUtf8Base64 = btoa(String.fromCharCode(0xff, 0xfe, 0xfd, 0xfc));

  const badInputs = [
    "",
    "   ",
    null,
    123,
    "!!!not-base64!!!",
    truncatedCode,
    truncatedAlignedCode,
    invalidUtf8Base64,
    toBase64("not json at all"),
    toBase64(JSON.stringify({ version: 99, diagnostic: null, lessons: {}, mistakeBank: [] })),
    toBase64(JSON.stringify({ version: 1, diagnostic: null, mistakeBank: [] })),
    toBase64(JSON.stringify({ version: 1, diagnostic: null, lessons: {} })),
    toBase64(JSON.stringify({ version: 1, diagnostic: [], lessons: {}, mistakeBank: [] })),
    toBase64(
      JSON.stringify({
        version: 1,
        diagnostic: null,
        lessons: { "m1-l1": { firstTryCorrect: "bad" } },
        mistakeBank: []
      })
    ),
    toBase64(
      JSON.stringify({
        version: 1,
        diagnostic: null,
        lessons: {},
        mistakeBank: [{ itemId: "", source: "diagnostic", skillTag: "x", resolved: false }]
      })
    )
  ];

  for (const input of badInputs) {
    const result = decodeSyncCode(input);
    assert.equal(result.ok, false, `Expected failure for input: ${String(input)}`);
    assert.equal(typeof result.error, "string");
    assert.ok(result.error.length > 0);
  }
});
