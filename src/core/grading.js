/**
 * Normalize German text for Swiss Standard German grading:
 * replaces ß/ẞ with ss/SS, collapses whitespace, optionally trims trailing
 * sentence punctuation, and lowercases unless caseSensitive is true.
 */
export function normalizeGerman(
  text,
  { caseSensitive = false, trimPunctuation = true } = {}
) {
  let value = String(text ?? "")
    .replace(/ß/g, "ss")
    .replace(/ẞ/g, "SS")
    .trim()
    .replace(/\s+/g, " ");

  if (trimPunctuation) {
    value = value.replace(/[.!?]+$/g, "").trim();
  }

  if (!caseSensitive) {
    value = value.toLowerCase();
  }

  return value;
}

/**
 * Count whitespace-separated words in a text draft.
 */
export function countWords(text) {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Determine whether the writing rubric and model answer are unlocked.
 */
export function isWritingUnlocked(draftText, draftedOnPaper) {
  return Boolean(draftedOnPaper) || countWords(draftText) >= 10;
}

function formatWordOrderExpected(item) {
  const firstOrder = item.acceptedOrders?.[0] ?? [];
  if (firstOrder.length === 0) return "";
  const [first, ...rest] = firstOrder;
  const capitalized = first.charAt(0).toUpperCase() + first.slice(1);
  const punctuation = item.endPunctuation ?? ".";
  return `${[capitalized, ...rest].join(" ")}${punctuation}`;
}

function resolveWordOrderTokens(item, response) {
  if (!Array.isArray(response) || response.length === 0) return null;
  if (typeof response[0] === "number") {
    const tokens = item.tokens ?? [];
    const seen = new Set();
    const mapped = [];
    for (const idx of response) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= tokens.length || seen.has(idx)) {
        return null;
      }
      seen.add(idx);
      mapped.push(tokens[idx]);
    }
    return mapped;
  }
  return response.map((token) => String(token ?? ""));
}

function gradeWordOrder(item, response) {
  const responseTokens = resolveWordOrderTokens(item, response);
  const options = { caseSensitive: Boolean(item.caseSensitive) };
  const normalizedResponse = responseTokens?.map((t) => normalizeGerman(t, options)) ?? null;
  const correct = Boolean(
    normalizedResponse &&
      (item.acceptedOrders ?? []).some((order) => {
        if (order.length !== normalizedResponse.length) return false;
        return order.every((token, index) => normalizeGerman(token, options) === normalizedResponse[index]);
      })
  );

  return {
    correct,
    expectedDisplay: formatWordOrderExpected(item),
    explanation: item.explanation ?? ""
  };
}

function gradeFillBlank(item, response) {
  const options = { caseSensitive: Boolean(item.caseSensitive) };
  const normalizedResponse = normalizeGerman(response, options);
  const accepted = item.acceptedAnswers ?? [];
  const correct =
    normalizedResponse.length > 0 &&
    accepted.some((answer) => normalizeGerman(answer, options) === normalizedResponse);

  return {
    correct,
    expectedDisplay: accepted[0] ?? "",
    explanation: item.explanation ?? ""
  };
}

function gradeWritingRubric(item, response) {
  const checklist = item.checklist ?? [];
  const checks = response?.checks ?? {};
  const score = checklist.reduce((sum, entry) => sum + (checks[entry.id] ? 1 : 0), 0);

  return {
    correct: true,
    expectedDisplay: item.modelAnswer ?? "",
    explanation: item.explanation ?? "",
    score,
    total: checklist.length
  };
}

/**
 * Grade any of the 5 supported exercise item types.
 */
export function gradeItem(item, response) {
  switch (item?.type) {
    case "multiple-choice": {
      const choices = item.choices ?? [];
      return {
        correct: response === item.correctIndex,
        expectedDisplay: choices[item.correctIndex] ?? "",
        explanation: item.explanation ?? ""
      };
    }
    case "true-false":
      return {
        correct: response === item.correct,
        expectedDisplay: item.correct ? "Richtig" : "Falsch",
        explanation: item.explanation ?? ""
      };
    case "word-order":
      return gradeWordOrder(item, response);
    case "fill-blank":
      return gradeFillBlank(item, response);
    case "writing-rubric":
      return gradeWritingRubric(item, response);
    default:
      throw new Error(`Unsupported item type: ${item?.type}`);
  }
}
