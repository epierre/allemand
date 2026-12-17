import test from "node:test";
import assert from "node:assert/strict";
import { normalizeGerman, countWords, isWritingUnlocked, gradeItem } from "../src/core/grading.js";

test("normalizeGerman normalizes Swiss ss, whitespace, trailing punctuation, and case", () => {
  assert.equal(normalizeGerman("  große   Strasse! "), "grosse strasse");
  assert.equal(normalizeGerman("  große   Strasse ! "), "grosse strasse");
  assert.equal(normalizeGerman("Sie", { caseSensitive: true }), "Sie");
  assert.equal(normalizeGerman("sie", { caseSensitive: true }), "sie");
  assert.equal(normalizeGerman("Ja!", { trimPunctuation: false }), "ja!");
  assert.equal(normalizeGerman(null), "");
  assert.equal(normalizeGerman(undefined), "");
});

test("countWords and isWritingUnlocked enforce >= 10 words or paper draft toggle", () => {
  assert.equal(countWords("   \n\t "), 0);
  assert.equal(countWords(""), 0);
  assert.equal(countWords(null), 0);
  assert.equal(countWords("Guten Tag, ich komme morgen."), 5);
  assert.equal(isWritingUnlocked("eins zwei drei vier fünf sechs sieben acht neun", false), false);
  assert.equal(isWritingUnlocked("eins zwei drei vier fünf sechs sieben acht neun zehn", false), true);
  assert.equal(isWritingUnlocked("", true), true);
});

test("gradeItem scores multiple-choice and true-false", () => {
  const mc = { id: "mc1", type: "multiple-choice", skillTag: "verb-position-2", prompt: "Q", choices: ["A", "B"], correctIndex: 1, explanation: "B is right." };
  assert.deepEqual(gradeItem(mc, 1), { correct: true, expectedDisplay: "B", explanation: "B is right." });
  assert.equal(gradeItem(mc, 0).correct, false);
  assert.equal(gradeItem(mc, null).correct, false);

  const tf = { id: "tf1", type: "true-false", skillTag: "swiss-reading-a1", prompt: "S", correct: false, explanation: "No Sundays." };
  assert.equal(gradeItem(tf, false).correct, true);
  assert.equal(gradeItem(tf, true).expectedDisplay, "Falsch");
  assert.equal(gradeItem(tf, undefined).correct, false);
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
  assert.deepEqual(gradeItem(wo, [2, 1, 0, 3, 4, 5]), {
    correct: true,
    expectedDisplay: "Ich und du und er kommen.",
    explanation: "Verb stays at the end or Position 2."
  });
  assert.equal(gradeItem(wo, [5, 0, 1, 2, 3, 4]).correct, false);
  assert.equal(gradeItem(wo, ["Du", "und", "ich", "und", "er", "kommen"]).correct, true);
  assert.equal(gradeItem(wo, []).correct, false);
  assert.equal(gradeItem(wo, null).correct, false);
  assert.equal(gradeItem(wo, [0, 99]).correct, false);
  assert.equal(gradeItem(wo, [2, 1, 0, 1, 4, 5]).correct, false);

  const woQuestion = {
    id: "wo2",
    type: "word-order",
    skillTag: "questions-negation",
    prompt: "Ask politely",
    tokens: ["kommen", "Sie", "mit"],
    acceptedOrders: [["kommen", "Sie", "mit"]],
    endPunctuation: "?",
    explanation: "Verb first in yes/no questions."
  };
  assert.equal(gradeItem(woQuestion, [0, 1, 2]).expectedDisplay, "Kommen Sie mit?");
});

test("gradeItem scores fill-blank with Swiss ss and optional case sensitivity", () => {
  const fb1 = { id: "fb1", type: "fill-blank", skillTag: "present-tense-separable", prompt: "Fill", sentenceTemplate: "Ich ___ in Zollikon.", mode: "type", acceptedAnswers: ["heisse"], explanation: "heissen -> ich heisse" };
  assert.equal(gradeItem(fb1, " heiße ").correct, true);
  assert.equal(gradeItem(fb1, "HEISSE.").correct, true);
  assert.equal(gradeItem(fb1, "   ").correct, false);
  assert.equal(gradeItem(fb1, null).correct, false);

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
  assert.deepEqual(gradeItem(wr, null), {
    correct: true,
    expectedDisplay: "Hallo!",
    explanation: "",
    score: 0,
    total: 2
  });
});

test("gradeItem throws on unsupported item type", () => {
  assert.throws(() => gradeItem({ type: "unknown" }, "x"), /Unsupported item type/);
});
