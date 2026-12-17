import test from "node:test";
import assert from "node:assert/strict";
import {
  createDrillSession,
  getCurrentItem,
  submitDrillAnswer,
  acknowledgeRevealedItem,
  isSessionComplete,
  buildPracticeQueue
} from "../src/core/session.js";
import { createEmptyState, addMistakes, resolveMistake } from "../src/core/storage.js";

const ITEMS = [
  {
    id: "q1",
    type: "multiple-choice",
    skillTag: "verb-position-2",
    prompt: "Pick A",
    choices: ["A", "B"],
    correctIndex: 0,
    explanation: "A is right."
  },
  {
    id: "q2",
    type: "true-false",
    skillTag: "swiss-reading-a1",
    prompt: "True?",
    correct: true,
    explanation: "Yes, true."
  },
  {
    id: "q3",
    type: "fill-blank",
    skillTag: "present-tense-separable",
    prompt: "Fill",
    sentenceTemplate: "Ich ___ in Zollikon.",
    mode: "type",
    acceptedAnswers: ["wohne"],
    explanation: "ich wohne"
  }
];

test("main pass without misses completes immediately with full first-try score", () => {
  let session = createDrillSession(ITEMS);
  assert.equal(isSessionComplete(session), false);

  const answers = [0, true, "wohne"];
  answers.forEach((answer, idx) => {
    const current = getCurrentItem(session);
    assert.equal(current.item.id, ITEMS[idx].id);
    assert.equal(current.isRetryRound, false);
    assert.equal(current.remainingInRound, ITEMS.length - idx);
    assert.equal(current.retryMissCount, 0);

    const step = submitDrillAnswer(session, answer);
    assert.equal(step.result.correct, true);
    assert.equal(step.firstAttemptHit, true);
    assert.equal(step.firstAttemptMiss, false);
    assert.equal(step.mustAcknowledgeReveal, false);
    session = step.session;
  });

  assert.equal(isSessionComplete(session), true);
  assert.equal(getCurrentItem(session), null);
  assert.equal(session.stats.firstTryCorrect, ITEMS.length);
  assert.equal(session.stats.firstTryTotal, ITEMS.length);
  assert.equal(session.stats.retryCleared, 0);
});

test("Stage 3 Retry Round queues first-pass misses and clears them on correct retry", () => {
  const s0 = createDrillSession(ITEMS);

  // Miss q1 on first pass
  const step1 = submitDrillAnswer(s0, 1);
  assert.equal(step1.result.correct, false);
  assert.equal(step1.firstAttemptMiss, true);
  assert.equal(step1.firstAttemptHit, false);
  assert.equal(step1.mustAcknowledgeReveal, false);
  // Original session object remains untouched
  assert.equal(getCurrentItem(s0).item.id, "q1");
  assert.equal(s0.retryQueue.length, 0);

  // Hit q2 and q3 on first pass
  const step2 = submitDrillAnswer(step1.session, true);
  assert.equal(step2.firstAttemptHit, true);
  const step3 = submitDrillAnswer(step2.session, "wohne");
  assert.equal(step3.firstAttemptHit, true);

  // Now in Retry Round with q1
  const retryCurrent = getCurrentItem(step3.session);
  assert.equal(isSessionComplete(step3.session), false);
  assert.equal(retryCurrent.item.id, "q1");
  assert.equal(retryCurrent.isRetryRound, true);
  assert.equal(retryCurrent.remainingInRound, 1);
  assert.equal(retryCurrent.retryMissCount, 0);

  // Answering q1 correctly clears retry round without incrementing firstTryCorrect
  const step4 = submitDrillAnswer(step3.session, 0);
  assert.equal(step4.result.correct, true);
  assert.equal(step4.firstAttemptHit, false);
  assert.equal(step4.firstAttemptMiss, false);
  assert.equal(step4.mustAcknowledgeReveal, false);
  assert.equal(isSessionComplete(step4.session), true);
  assert.equal(getCurrentItem(step4.session), null);
  assert.equal(step4.session.stats.firstTryCorrect, 2);
  assert.equal(step4.session.stats.retryCleared, 1);
});

test("anti-stuck reveal guard triggers after 2 retry misses (3 total) and holds until acknowledgeRevealedItem", () => {
  let session = createDrillSession([ITEMS[0], ITEMS[1]], {
    enableRetry: true,
    maxRetryMisses: 2
  });

  // Main pass: miss q1, hit q2
  session = submitDrillAnswer(session, 1).session;
  session = submitDrillAnswer(session, true).session;

  // Retry miss #1 on q1
  const retryMiss1 = submitDrillAnswer(session, 1);
  assert.equal(retryMiss1.result.correct, false);
  assert.equal(retryMiss1.mustAcknowledgeReveal, false);
  assert.equal(retryMiss1.firstAttemptMiss, false);
  assert.equal(getCurrentItem(retryMiss1.session).item.id, "q1");
  assert.equal(getCurrentItem(retryMiss1.session).retryMissCount, 1);

  // Retry miss #2 on q1 (3rd total miss) -> triggers reveal lock
  const retryMiss2 = submitDrillAnswer(retryMiss1.session, 1);
  assert.equal(retryMiss2.result.correct, false);
  assert.equal(retryMiss2.mustAcknowledgeReveal, true);
  assert.equal(isSessionComplete(retryMiss2.session), false);
  assert.equal(getCurrentItem(retryMiss2.session).item.id, "q1");
  assert.equal(getCurrentItem(retryMiss2.session).retryMissCount, 2);

  // Acknowledge revealed item advances cleanly to complete the session
  const finished = acknowledgeRevealedItem(retryMiss2.session);
  assert.equal(isSessionComplete(finished), true);
  assert.equal(getCurrentItem(finished), null);
  assert.equal(finished.stats.firstTryCorrect, 1);
  assert.equal(finished.stats.retryCleared, 0);
  // Prior session remains unacknowledged
  assert.equal(isSessionComplete(retryMiss2.session), false);
});

test("anti-stuck reveal guard advances to remaining retry items when revealed item is not last", () => {
  let session = createDrillSession([ITEMS[0], ITEMS[1]]);
  // Miss both q1 and q2 on main pass
  session = submitDrillAnswer(session, 1).session;
  session = submitDrillAnswer(session, false).session;

  // Retry: miss q1 -> rotates to q2; answer q2 right -> back to q1; miss q1 again -> reveal lock
  session = submitDrillAnswer(session, 1).session;
  assert.equal(getCurrentItem(session).item.id, "q2");
  session = submitDrillAnswer(session, true).session;
  assert.equal(getCurrentItem(session).item.id, "q1");

  const reveal = submitDrillAnswer(session, 1);
  assert.equal(reveal.mustAcknowledgeReveal, true);
  const afterAck = acknowledgeRevealedItem(reveal.session);
  assert.equal(isSessionComplete(afterAck), true);

  // Also test when revealed item is NOT the last item in retryQueue
  let s2 = createDrillSession([ITEMS[0], ITEMS[1]]);
  s2 = submitDrillAnswer(s2, 1).session;
  s2 = submitDrillAnswer(s2, false).session;
  // Miss q1 (#1), miss q2 (#1), miss q1 (#2 -> reveal while q2 still remains)
  s2 = submitDrillAnswer(s2, 1).session;
  s2 = submitDrillAnswer(s2, false).session;
  const r2 = submitDrillAnswer(s2, 1);
  assert.equal(r2.mustAcknowledgeReveal, true);
  const next = acknowledgeRevealedItem(r2.session);
  assert.equal(isSessionComplete(next), false);
  assert.equal(getCurrentItem(next).item.id, "q2");
});

test("enableRetry: false never queues retries even when items are missed", () => {
  let session = createDrillSession(ITEMS, { enableRetry: false });
  const step1 = submitDrillAnswer(session, 1); // miss q1
  assert.equal(step1.result.correct, false);
  assert.equal(step1.firstAttemptMiss, true);
  assert.equal(step1.session.retryQueue.length, 0);

  session = submitDrillAnswer(step1.session, true).session;
  session = submitDrillAnswer(session, "wohne").session;
  assert.equal(isSessionComplete(session), true);
  assert.equal(session.stats.firstTryCorrect, 2);
});

test("empty drill session starts complete", () => {
  const session = createDrillSession([]);
  assert.equal(isSessionComplete(session), true);
  assert.equal(getCurrentItem(session), null);
});

test("buildPracticeQueue extracts up to maxItems unresolved items and skips resolved or missing IDs", () => {
  let state = createEmptyState();
  const entries = [];
  const itemIndex = {};

  for (let i = 1; i <= 11; i++) {
    const id = `item-${i}`;
    entries.push({ itemId: id, source: "module-01", skillTag: "verb-position-2" });
    if (i !== 3) {
      // item-3 intentionally omitted from itemIndex to simulate retired/missing ID
      itemIndex[id] = { id, type: "multiple-choice", prompt: `Q${i}`, choices: ["a", "b"], correctIndex: 0 };
    }
  }

  state = addMistakes(state, entries);
  state = resolveMistake(state, "item-1");
  state = resolveMistake(state, "item-2");

  const queue = buildPracticeQueue(state, itemIndex);
  assert.equal(queue.length, 8);
  assert.deepEqual(
    queue.map((item) => item.id),
    ["item-4", "item-5", "item-6", "item-7", "item-8", "item-9", "item-10", "item-11"]
  );

  const capped = buildPracticeQueue(state, itemIndex, 3);
  assert.deepEqual(
    capped.map((item) => item.id),
    ["item-4", "item-5", "item-6"]
  );
});
