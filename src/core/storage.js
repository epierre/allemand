export const STORAGE_KEY = "kde_a2_study_v1";
export const STATE_VERSION = 1;

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneValue(value) {
  if (Array.isArray(value)) {
    return value.map((item) => cloneValue(item));
  }
  if (isPlainObject(value)) {
    const copy = {};
    for (const [key, val] of Object.entries(value)) {
      if (key === "__proto__") continue;
      copy[key] = cloneValue(val);
    }
    return copy;
  }
  return value;
}

function isValidDiagnostic(diagnostic) {
  if (diagnostic === null) return true;
  if (!isPlainObject(diagnostic)) return false;
  if (diagnostic.completedAt !== undefined && typeof diagnostic.completedAt !== "string") {
    return false;
  }
  if (diagnostic.answers !== undefined && !isPlainObject(diagnostic.answers)) {
    return false;
  }
  if (diagnostic.bucketScores !== undefined && !isPlainObject(diagnostic.bucketScores)) {
    return false;
  }
  if (diagnostic.writingDraft !== undefined && typeof diagnostic.writingDraft !== "string") {
    return false;
  }
  if (diagnostic.writingChecks !== undefined && !isPlainObject(diagnostic.writingChecks)) {
    return false;
  }
  return true;
}

function isValidLessonEntry(entry) {
  return (
    isPlainObject(entry) &&
    typeof entry.completedAt === "string" &&
    typeof entry.firstTryCorrect === "number" &&
    Number.isFinite(entry.firstTryCorrect) &&
    typeof entry.firstTryTotal === "number" &&
    Number.isFinite(entry.firstTryTotal) &&
    typeof entry.durationSec === "number" &&
    Number.isFinite(entry.durationSec)
  );
}

function isValidMistakeEntry(entry) {
  return (
    isPlainObject(entry) &&
    typeof entry.itemId === "string" &&
    entry.itemId.length > 0 &&
    typeof entry.source === "string" &&
    typeof entry.skillTag === "string" &&
    typeof entry.resolved === "boolean"
  );
}

function isValidState(parsed) {
  if (!isPlainObject(parsed)) return false;
  if (parsed.version !== STATE_VERSION) return false;
  if (!isValidDiagnostic(parsed.diagnostic)) return false;
  if (!isPlainObject(parsed.lessons)) return false;
  if (!Object.values(parsed.lessons).every(isValidLessonEntry)) return false;
  if (!Array.isArray(parsed.mistakeBank)) return false;
  if (!parsed.mistakeBank.every(isValidMistakeEntry)) return false;
  return true;
}

function cloneState(state) {
  const base = state ?? createEmptyState();
  return {
    version: STATE_VERSION,
    diagnostic: base.diagnostic ? cloneValue(base.diagnostic) : null,
    lessons: cloneValue(base.lessons ?? {}),
    mistakeBank: Array.isArray(base.mistakeBank)
      ? base.mistakeBank.map((entry) => ({
          itemId: entry.itemId,
          source: entry.source,
          skillTag: entry.skillTag,
          resolved: Boolean(entry.resolved)
        }))
      : []
  };
}

/**
 * Create a fresh empty persisted state matching schema version 1.
 */
export function createEmptyState() {
  return {
    version: STATE_VERSION,
    diagnostic: null,
    lessons: {},
    mistakeBank: []
  };
}

/**
 * Load and validate state from a Storage-compatible object, falling back
 * cleanly to createEmptyState() when missing or corrupted.
 */
export function loadState(storage) {
  if (!storage || typeof storage.getItem !== "function") {
    return createEmptyState();
  }
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (typeof raw !== "string" || raw.length === 0) {
      return createEmptyState();
    }
    const parsed = JSON.parse(raw);
    if (!isValidState(parsed)) {
      return createEmptyState();
    }
    return cloneState(parsed);
  } catch {
    return createEmptyState();
  }
}

/**
 * Persist state as JSON under STORAGE_KEY.
 */
export function saveState(storage, state) {
  if (!storage || typeof storage.setItem !== "function") {
    return;
  }
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}

/**
 * Clear persisted state from storage and return a fresh empty state.
 */
export function resetState(storage) {
  if (storage && typeof storage.removeItem === "function") {
    storage.removeItem(STORAGE_KEY);
  }
  return createEmptyState();
}

/**
 * Immutably record diagnostic results onto state.
 */
export function recordDiagnosticResult(state, diagnosticPayload) {
  const next = cloneState(state);
  next.diagnostic = {
    completedAt: String(diagnosticPayload?.completedAt ?? new Date().toISOString()),
    answers: cloneValue(diagnosticPayload?.answers ?? {}),
    bucketScores: cloneValue(diagnosticPayload?.bucketScores ?? {}),
    writingDraft: String(diagnosticPayload?.writingDraft ?? ""),
    writingChecks: cloneValue(diagnosticPayload?.writingChecks ?? {})
  };
  return next;
}

/**
 * Immutably record completion metrics for a single lesson.
 */
export function recordLessonResult(state, lessonId, lessonPayload) {
  const next = cloneState(state);
  next.lessons[lessonId] = {
    completedAt: String(lessonPayload?.completedAt ?? new Date().toISOString()),
    firstTryCorrect: Number(lessonPayload?.firstTryCorrect ?? 0),
    firstTryTotal: Number(lessonPayload?.firstTryTotal ?? 0),
    durationSec: Number(lessonPayload?.durationSec ?? 0)
  };
  return next;
}

/**
 * Immutably add missed items to the Mistake Bank, deduplicating by itemId
 * and re-opening any previously resolved item if missed again.
 */
export function addMistakes(state, entries) {
  const next = cloneState(state);
  const indexById = new Map(next.mistakeBank.map((entry, idx) => [entry.itemId, idx]));

  for (const entry of entries ?? []) {
    if (!entry || typeof entry.itemId !== "string" || entry.itemId.length === 0) {
      continue;
    }
    if (indexById.has(entry.itemId)) {
      const idx = indexById.get(entry.itemId);
      const existing = next.mistakeBank[idx];
      next.mistakeBank[idx] = {
        itemId: existing.itemId,
        source: entry.source ? String(entry.source) : existing.source,
        skillTag: entry.skillTag ? String(entry.skillTag) : existing.skillTag,
        resolved: false
      };
    } else {
      indexById.set(entry.itemId, next.mistakeBank.length);
      next.mistakeBank.push({
        itemId: entry.itemId,
        source: String(entry.source ?? ""),
        skillTag: String(entry.skillTag ?? ""),
        resolved: false
      });
    }
  }

  return next;
}

/**
 * Immutably mark a Mistake Bank item as resolved.
 */
export function resolveMistake(state, itemId) {
  const next = cloneState(state);
  next.mistakeBank = next.mistakeBank.map((entry) =>
    entry.itemId === itemId ? { ...entry, resolved: true } : entry
  );
  return next;
}

/**
 * Return cloned unresolved Mistake Bank entries.
 */
export function getUnresolvedMistakes(state) {
  const bank = Array.isArray(state?.mistakeBank) ? state.mistakeBank : [];
  return bank.filter((entry) => !entry.resolved).map((entry) => ({ ...entry }));
}

/**
 * Encode state as a UTF-8 safe base64 sync code.
 */
export function encodeSyncCode(state) {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return btoa(binary);
}

/**
 * Decode and strictly validate a UTF-8 base64 sync code without throwing.
 */
export function decodeSyncCode(code) {
  if (typeof code !== "string") {
    return { ok: false, error: "Sync code must be a string." };
  }
  const normalized = code.replace(/\s+/g, "");
  if (normalized.length === 0 || normalized.length % 4 !== 0) {
    return { ok: false, error: "Sync code is empty or truncated." };
  }
  try {
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const parsed = JSON.parse(json);
    if (!isValidState(parsed)) {
      return {
        ok: false,
        error: "Sync code has an unsupported version or invalid state structure."
      };
    }
    return { ok: true, state: cloneState(parsed) };
  } catch {
    return { ok: false, error: "Invalid or corrupted sync code." };
  }
}
