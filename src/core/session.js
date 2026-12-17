import { gradeItem } from "./grading.js";
import { getUnresolvedMistakes } from "./storage.js";

function cloneSession(session, overrides = {}) {
  const firstTryCorrect = overrides.firstTryCorrect ?? session.firstTryCorrect;
  const firstTryTotal = overrides.firstTryTotal ?? session.firstTryTotal;
  const retryCleared = overrides.retryCleared ?? session.retryCleared;

  return {
    queue: overrides.queue ?? [...session.queue],
    retryQueue: overrides.retryQueue ?? [...session.retryQueue],
    retryMissCounts: overrides.retryMissCounts ?? { ...session.retryMissCounts },
    pendingRevealItemId:
      overrides.pendingRevealItemId !== undefined
        ? overrides.pendingRevealItemId
        : session.pendingRevealItemId,
    firstTrySeen: overrides.firstTrySeen ?? new Set(session.firstTrySeen),
    firstTryCorrect,
    firstTryTotal,
    retryCleared,
    stats: {
      firstTryCorrect,
      firstTryTotal,
      retryCleared
    },
    enableRetry: session.enableRetry,
    maxRetryMisses: session.maxRetryMisses
  };
}

/**
 * Create an immutable drill session supporting optional Stage 3 Retry Round
 * and a max-retry-miss reveal guard.
 */
export function createDrillSession(items, { enableRetry = true, maxRetryMisses = 2 } = {}) {
  const list = Array.isArray(items) ? [...items] : [];
  const normalizedMaxRetry =
    Number.isInteger(maxRetryMisses) && maxRetryMisses >= 1 ? maxRetryMisses : 2;

  return {
    queue: list,
    retryQueue: [],
    retryMissCounts: {},
    pendingRevealItemId: null,
    firstTrySeen: new Set(),
    firstTryCorrect: 0,
    firstTryTotal: list.length,
    retryCleared: 0,
    stats: {
      firstTryCorrect: 0,
      firstTryTotal: list.length,
      retryCleared: 0
    },
    enableRetry: Boolean(enableRetry),
    maxRetryMisses: normalizedMaxRetry
  };
}

/**
 * Return true once main queue, retry queue, and any pending reveal are cleared.
 */
export function isSessionComplete(session) {
  if (!session) return true;
  return (
    session.queue.length === 0 &&
    session.retryQueue.length === 0 &&
    session.pendingRevealItemId === null
  );
}

/**
 * Return the active exercise item and round metadata, or null when complete.
 */
export function getCurrentItem(session) {
  if (isSessionComplete(session)) {
    return null;
  }

  if (session.queue.length > 0) {
    return {
      item: session.queue[0],
      isRetryRound: false,
      remainingInRound: session.queue.length,
      retryMissCount: 0
    };
  }

  if (session.retryQueue.length > 0) {
    const item = session.retryQueue[0];
    return {
      item,
      isRetryRound: true,
      remainingInRound: session.retryQueue.length,
      retryMissCount: session.retryMissCounts[item.id] ?? 0
    };
  }

  return null;
}

/**
 * Submit an answer for the current item, advancing queues immutably.
 */
export function submitDrillAnswer(session, response) {
  if (isSessionComplete(session)) {
    throw new Error("Cannot submit answer: drill session is already complete.");
  }
  if (session.pendingRevealItemId !== null) {
    throw new Error("Cannot submit answer: revealed item must be acknowledged first.");
  }

  const current = getCurrentItem(session);
  const { item, isRetryRound } = current;
  const result = gradeItem(item, response);

  const nextQueue = [...session.queue];
  const nextRetryQueue = [...session.retryQueue];
  const nextRetryMissCounts = { ...session.retryMissCounts };
  const nextFirstTrySeen = new Set(session.firstTrySeen);

  let nextFirstTryCorrect = session.firstTryCorrect;
  let nextRetryCleared = session.retryCleared;
  let nextPendingRevealItemId = null;
  let mustAcknowledgeReveal = false;
  let firstAttemptMiss = false;
  let firstAttemptHit = false;

  if (!isRetryRound) {
    nextQueue.shift();
    if (!nextFirstTrySeen.has(item.id)) {
      nextFirstTrySeen.add(item.id);
      if (result.correct) {
        firstAttemptHit = true;
        nextFirstTryCorrect += 1;
      } else {
        firstAttemptMiss = true;
        if (session.enableRetry) {
          nextRetryQueue.push(item);
        }
      }
    } else if (!result.correct && session.enableRetry) {
      nextRetryQueue.push(item);
    }
  } else if (result.correct) {
    nextRetryQueue.shift();
    nextRetryCleared += 1;
  } else {
    const misses = (nextRetryMissCounts[item.id] ?? 0) + 1;
    nextRetryMissCounts[item.id] = misses;
    if (misses >= session.maxRetryMisses) {
      mustAcknowledgeReveal = true;
      nextPendingRevealItemId = item.id;
    } else {
      nextRetryQueue.push(nextRetryQueue.shift());
    }
  }

  const nextSession = cloneSession(session, {
    queue: nextQueue,
    retryQueue: nextRetryQueue,
    retryMissCounts: nextRetryMissCounts,
    pendingRevealItemId: nextPendingRevealItemId,
    firstTrySeen: nextFirstTrySeen,
    firstTryCorrect: nextFirstTryCorrect,
    retryCleared: nextRetryCleared
  });

  return {
    session: nextSession,
    result,
    mustAcknowledgeReveal,
    firstAttemptMiss,
    firstAttemptHit
  };
}

/**
 * Acknowledge the answer revealed after maxRetryMisses and advance cleanly.
 */
export function acknowledgeRevealedItem(session) {
  if (!session || session.pendingRevealItemId === null) {
    return session ? cloneSession(session) : session;
  }

  const nextRetryQueue = [...session.retryQueue];
  const idx = nextRetryQueue.findIndex((item) => item.id === session.pendingRevealItemId);
  if (idx !== -1) {
    nextRetryQueue.splice(idx, 1);
  }

  return cloneSession(session, {
    retryQueue: nextRetryQueue,
    pendingRevealItemId: null
  });
}

/**
 * Build a Practice Mistakes queue from unresolved Mistake Bank entries,
 * skipping resolved or missing/retired item IDs and capping at maxItems.
 */
export function buildPracticeQueue(state, itemIndex, maxItems = 8) {
  const limit = Number.isInteger(maxItems) && maxItems >= 0 ? maxItems : 8;
  if (limit === 0) return [];

  const unresolved = getUnresolvedMistakes(state);
  const seen = new Set();
  const queue = [];

  for (const entry of unresolved) {
    if (queue.length >= limit) break;
    if (!entry?.itemId || seen.has(entry.itemId)) continue;

    const item =
      itemIndex instanceof Map ? itemIndex.get(entry.itemId) : itemIndex?.[entry.itemId];
    if (!item) continue;

    seen.add(entry.itemId);
    queue.push(item);
  }

  return queue;
}
