import { countWords, normalizeGerman } from "./grading.js";

const REQUIRED_BUCKETS = ["a1-core", "a2-bridge", "swiss-reading"];
const EXPECTED_DIAGNOSTIC_BUCKET_COUNTS = {
  "a1-core": 6,
  "a2-bridge": 6,
  "swiss-reading": 6
};
const VALID_ITEM_TYPES = new Set([
  "multiple-choice",
  "true-false",
  "word-order",
  "fill-blank",
  "writing-rubric"
]);

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function hasEszett(text) {
  return typeof text === "string" && /[ßẞ]/u.test(text);
}

function checkNoEszett(errors, context, text) {
  if (hasEszett(text)) {
    errors.push(`${context}: Swiss Standard German forbids 'ß'/'ẞ' (use 'ss').`);
  }
}

function checkStringsForEszett(errors, context, value) {
  if (typeof value === "string") {
    checkNoEszett(errors, context, value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, idx) => checkStringsForEszett(errors, `${context}[${idx}]`, entry));
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, entry] of Object.entries(value)) {
      checkStringsForEszett(errors, `${context}.${key}`, entry);
    }
  }
}

function toMultiset(tokens) {
  const counts = new Map();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

function multisetsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [key, count] of a.entries()) {
    if (b.get(key) !== count) return false;
  }
  return true;
}

function validatePassages(errors, passages, context, seenPassageIds, { minCount = 0 } = {}) {
  const localIds = new Set();
  if (!Array.isArray(passages)) {
    if (minCount > 0 || passages !== undefined) {
      errors.push(`${context}: passages must be an array.`);
    }
    return localIds;
  }

  if (passages.length < minCount) {
    errors.push(`${context}: expected at least ${minCount} passages, found ${passages.length}.`);
  }

  passages.forEach((passage, idx) => {
    const pCtx = `${context}.passages[${idx}]`;
    if (!isPlainObject(passage)) {
      errors.push(`${pCtx}: must be an object.`);
      return;
    }
    if (!isNonEmptyString(passage.id)) {
      errors.push(`${pCtx}.id: must be a non-empty string.`);
    } else if (seenPassageIds.has(passage.id)) {
      errors.push(`${pCtx}.id: duplicate passage id "${passage.id}".`);
    } else {
      seenPassageIds.add(passage.id);
      localIds.add(passage.id);
    }
    if (!isNonEmptyString(passage.title)) {
      errors.push(`${pCtx}.title: must be a non-empty string.`);
    } else {
      checkNoEszett(errors, `${pCtx}.title`, passage.title);
    }
    if (!isNonEmptyString(passage.body)) {
      errors.push(`${pCtx}.body: must be a non-empty string.`);
    } else {
      checkNoEszett(errors, `${pCtx}.body`, passage.body);
    }
    if (passage.format !== undefined && !isNonEmptyString(passage.format)) {
      errors.push(`${pCtx}.format: must be a non-empty string when provided.`);
    }
  });

  return localIds;
}

function validateCurriculum(errors, curriculum) {
  if (!isPlainObject(curriculum)) {
    errors.push("curriculum: must be a plain object.");
    return { bucketIds: new Set(), skillTags: {}, moduleMetaMap: new Map(), lessonIds: new Set() };
  }

  const bucketIds = new Set();
  if (!isPlainObject(curriculum.buckets)) {
    errors.push("curriculum.buckets: must be a plain object.");
  } else {
    for (const [bucketId, entry] of Object.entries(curriculum.buckets)) {
      bucketIds.add(bucketId);
      if (!isPlainObject(entry) || !isNonEmptyString(entry.label)) {
        errors.push(`curriculum.buckets.${bucketId}: must have a non-empty label.`);
      }
    }
    for (const reqBucket of REQUIRED_BUCKETS) {
      if (!bucketIds.has(reqBucket)) {
        errors.push(`curriculum.buckets: missing required bucket "${reqBucket}".`);
      }
    }
  }

  const moduleMetaMap = new Map();
  const lessonIds = new Set();
  if (!Array.isArray(curriculum.modules) || curriculum.modules.length === 0) {
    errors.push("curriculum.modules: must be a non-empty array.");
  } else {
    curriculum.modules.forEach((mod, idx) => {
      const mCtx = `curriculum.modules[${idx}]`;
      if (!isPlainObject(mod)) {
        errors.push(`${mCtx}: must be an object.`);
        return;
      }
      if (!isNonEmptyString(mod.id)) {
        errors.push(`${mCtx}.id: must be a non-empty string.`);
      } else if (moduleMetaMap.has(mod.id)) {
        errors.push(`${mCtx}.id: duplicate module id "${mod.id}".`);
      } else {
        moduleMetaMap.set(mod.id, mod);
      }
      if (!isNonEmptyString(mod.title)) {
        errors.push(`${mCtx}.title: must be a non-empty string.`);
      }
      if (mod.status !== "active" && mod.status !== "upcoming") {
        errors.push(`${mCtx}.status: must be "active" or "upcoming".`);
      }
      if (mod.status === "active") {
        if (!isNonEmptyString(mod.dataPath)) {
          errors.push(`${mCtx}.dataPath: active module must declare dataPath.`);
        }
        if (!Array.isArray(mod.lessons) || mod.lessons.length === 0) {
          errors.push(`${mCtx}.lessons: active module must declare a non-empty lessons array.`);
        } else {
          const modLessonIds = new Set();
          mod.lessons.forEach((lesson, lIdx) => {
            const lCtx = `${mCtx}.lessons[${lIdx}]`;
            if (!isPlainObject(lesson) || !isNonEmptyString(lesson.id) || !isNonEmptyString(lesson.title)) {
              errors.push(`${lCtx}: must have non-empty id and title.`);
              return;
            }
            if (modLessonIds.has(lesson.id) || lessonIds.has(lesson.id)) {
              errors.push(`${lCtx}.id: duplicate lesson id "${lesson.id}".`);
              return;
            }
            modLessonIds.add(lesson.id);
            lessonIds.add(lesson.id);
          });
        }
      } else if (mod.status === "upcoming" && !isNonEmptyString(mod.description)) {
        errors.push(`${mCtx}.description: upcoming module must include a description.`);
      }
    });
  }

  const skillTags = {};
  if (!isPlainObject(curriculum.skillTags) || Object.keys(curriculum.skillTags).length === 0) {
    errors.push("curriculum.skillTags: must be a non-empty plain object.");
  } else {
    for (const [tag, meta] of Object.entries(curriculum.skillTags)) {
      const tCtx = `curriculum.skillTags.${tag}`;
      if (!isPlainObject(meta)) {
        errors.push(`${tCtx}: must be an object.`);
        continue;
      }
      if (!isNonEmptyString(meta.label)) {
        errors.push(`${tCtx}.label: must be a non-empty string.`);
      }
      if (meta.bucket !== null && (typeof meta.bucket !== "string" || !bucketIds.has(meta.bucket))) {
        errors.push(`${tCtx}.bucket: must be null or a defined bucket in curriculum.buckets.`);
      }
      if (
        meta.recommendedLessonId !== null &&
        meta.recommendedLessonId !== undefined &&
        (typeof meta.recommendedLessonId !== "string" || !lessonIds.has(meta.recommendedLessonId))
      ) {
        errors.push(`${tCtx}.recommendedLessonId: must be null or a valid lesson id.`);
      }
      if (
        meta.pass2Module !== null &&
        meta.pass2Module !== undefined &&
        (typeof meta.pass2Module !== "string" || !moduleMetaMap.has(meta.pass2Module))
      ) {
        errors.push(`${tCtx}.pass2Module: must be null or a valid module id.`);
      }
      skillTags[tag] = meta;
    }
  }

  return { bucketIds, skillTags, moduleMetaMap, lessonIds };
}

function validateMultipleChoice(errors, item, ctx) {
  if (!isNonEmptyString(item.prompt)) {
    errors.push(`${ctx}.prompt: must be a non-empty string.`);
  } else if (item.passageId) {
    checkNoEszett(errors, `${ctx}.prompt`, item.prompt);
  }
  if (!Array.isArray(item.choices) || item.choices.length < 2) {
    errors.push(`${ctx}.choices: must be an array with at least 2 choices.`);
    return;
  }
  item.choices.forEach((choice, idx) => {
    if (!isNonEmptyString(choice)) {
      errors.push(`${ctx}.choices[${idx}]: must be a non-empty string.`);
    } else {
      checkNoEszett(errors, `${ctx}.choices[${idx}]`, choice);
    }
  });
  if (
    !Number.isInteger(item.correctIndex) ||
    item.correctIndex < 0 ||
    item.correctIndex >= item.choices.length
  ) {
    errors.push(`${ctx}.correctIndex: must be an integer index within choices.`);
  }
}

function validateTrueFalse(errors, item, ctx) {
  if (!isNonEmptyString(item.prompt)) {
    errors.push(`${ctx}.prompt: must be a non-empty string.`);
  } else if (item.passageId) {
    checkNoEszett(errors, `${ctx}.prompt`, item.prompt);
  }
  if (typeof item.correct !== "boolean") {
    errors.push(`${ctx}.correct: must be a boolean.`);
  }
}

function validateWordOrder(errors, item, ctx) {
  if (!isNonEmptyString(item.prompt)) {
    errors.push(`${ctx}.prompt: must be a non-empty string.`);
  }
  if (item.cue !== undefined && !isNonEmptyString(item.cue)) {
    errors.push(`${ctx}.cue: must be a non-empty string when provided.`);
  }
  if (item.endPunctuation !== undefined && typeof item.endPunctuation !== "string") {
    errors.push(`${ctx}.endPunctuation: must be a string when provided.`);
  }
  if (!Array.isArray(item.tokens) || item.tokens.length === 0) {
    errors.push(`${ctx}.tokens: must be a non-empty array.`);
    return;
  }

  let tokensValid = true;
  item.tokens.forEach((token, idx) => {
    if (!isNonEmptyString(token)) {
      errors.push(`${ctx}.tokens[${idx}]: must be a non-empty string.`);
      tokensValid = false;
      return;
    }
    checkNoEszett(errors, `${ctx}.tokens[${idx}]`, token);
    if (/[.!?]$/.test(token.trim())) {
      errors.push(`${ctx}.tokens[${idx}]: token "${token}" must not carry trailing punctuation (. ? !).`);
    }
  });

  if (!Array.isArray(item.acceptedOrders) || item.acceptedOrders.length === 0) {
    errors.push(`${ctx}.acceptedOrders: must be a non-empty array of token arrays.`);
    return;
  }

  const expectedMultiset = tokensValid ? toMultiset(item.tokens) : null;
  item.acceptedOrders.forEach((order, idx) => {
    const oCtx = `${ctx}.acceptedOrders[${idx}]`;
    if (!Array.isArray(order) || order.length === 0) {
      errors.push(`${oCtx}: must be a non-empty array of tokens.`);
      return;
    }
    order.forEach((token, tIdx) => {
      if (!isNonEmptyString(token)) {
        errors.push(`${oCtx}[${tIdx}]: must be a non-empty string.`);
      } else {
        checkNoEszett(errors, `${oCtx}[${tIdx}]`, token);
      }
    });
    if (expectedMultiset && !multisetsEqual(expectedMultiset, toMultiset(order))) {
      errors.push(`${oCtx}: token multiset does not match tokens[].`);
    }
  });
}

function validateFillBlank(errors, item, ctx) {
  if (!isNonEmptyString(item.prompt)) {
    errors.push(`${ctx}.prompt: must be a non-empty string.`);
  }
  if (!isNonEmptyString(item.sentenceTemplate)) {
    errors.push(`${ctx}.sentenceTemplate: must be a non-empty string.`);
  } else {
    checkNoEszett(errors, `${ctx}.sentenceTemplate`, item.sentenceTemplate);
    if (item.sentenceTemplate.split("___").length !== 2) {
      errors.push(`${ctx}.sentenceTemplate: must contain exactly one "___" blank marker.`);
    }
  }
  if (item.mode !== "bank" && item.mode !== "type") {
    errors.push(`${ctx}.mode: must be "bank" or "type".`);
  }
  if (!Array.isArray(item.acceptedAnswers) || item.acceptedAnswers.length === 0) {
    errors.push(`${ctx}.acceptedAnswers: must be a non-empty array.`);
  } else {
    item.acceptedAnswers.forEach((ans, idx) => {
      if (!isNonEmptyString(ans)) {
        errors.push(`${ctx}.acceptedAnswers[${idx}]: must be a non-empty string.`);
      } else {
        checkNoEszett(errors, `${ctx}.acceptedAnswers[${idx}]`, ans);
      }
    });
  }

  if (item.bank !== undefined) {
    if (!Array.isArray(item.bank)) {
      errors.push(`${ctx}.bank: must be an array.`);
    } else {
      item.bank.forEach((choice, idx) => {
        if (!isNonEmptyString(choice)) {
          errors.push(`${ctx}.bank[${idx}]: must be a non-empty string.`);
        } else {
          checkNoEszett(errors, `${ctx}.bank[${idx}]`, choice);
        }
      });
    }
  }

  if (item.mode === "bank") {
    if (!Array.isArray(item.bank) || item.bank.length === 0) {
      errors.push(`${ctx}.bank: mode "bank" requires a non-empty bank array.`);
    } else if (Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length > 0) {
      const opts = { caseSensitive: Boolean(item.caseSensitive) };
      const hasMatch = item.bank.some(
        (choice) =>
          typeof choice === "string" &&
          item.acceptedAnswers.some(
            (ans) => typeof ans === "string" && normalizeGerman(choice, opts) === normalizeGerman(ans, opts)
          )
      );
      if (!hasMatch) {
        errors.push(`${ctx}.bank: bank must contain at least one accepted answer.`);
      }
    }
  }
}

function validateWritingRubric(errors, item, ctx) {
  if (!isNonEmptyString(item.scenario)) {
    errors.push(`${ctx}.scenario: must be a non-empty string.`);
  } else {
    checkNoEszett(errors, `${ctx}.scenario`, item.scenario);
  }
  if (item.scenarioHintEn !== undefined && !isNonEmptyString(item.scenarioHintEn)) {
    errors.push(`${ctx}.scenarioHintEn: must be a non-empty string when provided.`);
  }
  if (!Array.isArray(item.bulletPoints) || item.bulletPoints.length === 0) {
    errors.push(`${ctx}.bulletPoints: must be a non-empty array.`);
  } else {
    item.bulletPoints.forEach((bp, idx) => {
      if (!isNonEmptyString(bp)) {
        errors.push(`${ctx}.bulletPoints[${idx}]: must be a non-empty string.`);
      } else {
        checkNoEszett(errors, `${ctx}.bulletPoints[${idx}]`, bp);
      }
    });
  }
  if (item.bulletHintsEn !== undefined) {
    if (!Array.isArray(item.bulletHintsEn)) {
      errors.push(`${ctx}.bulletHintsEn: must be an array when provided.`);
    } else if (Array.isArray(item.bulletPoints) && item.bulletHintsEn.length !== item.bulletPoints.length) {
      errors.push(`${ctx}.bulletHintsEn: length must match bulletPoints.`);
    }
  }
  if (
    !isPlainObject(item.targetWords) ||
    !Number.isFinite(item.targetWords.min) ||
    !Number.isFinite(item.targetWords.max) ||
    item.targetWords.min <= 0 ||
    item.targetWords.min > item.targetWords.max
  ) {
    errors.push(`${ctx}.targetWords: must have valid positive min <= max.`);
  }
  if (!isNonEmptyString(item.modelAnswer)) {
    errors.push(`${ctx}.modelAnswer: must be a non-empty string.`);
  } else {
    checkNoEszett(errors, `${ctx}.modelAnswer`, item.modelAnswer);
  }
  if (!Array.isArray(item.checklist) || item.checklist.length === 0) {
    errors.push(`${ctx}.checklist: must be a non-empty array.`);
  } else {
    const checkIds = new Set();
    item.checklist.forEach((entry, idx) => {
      if (!isPlainObject(entry) || !isNonEmptyString(entry.id) || !isNonEmptyString(entry.label)) {
        errors.push(`${ctx}.checklist[${idx}]: must have non-empty id and label.`);
        return;
      }
      if (checkIds.has(entry.id)) {
        errors.push(`${ctx}.checklist[${idx}].id: duplicate checklist id "${entry.id}".`);
      } else {
        checkIds.add(entry.id);
      }
    });
  }
}

function validateItem(errors, item, ctx, { skillTags, localPassageIds, seenItemIds }) {
  if (!isPlainObject(item)) {
    errors.push(`${ctx}: item must be a plain object.`);
    return;
  }
  if (!isNonEmptyString(item.id)) {
    errors.push(`${ctx}.id: must be a non-empty string.`);
  } else if (seenItemIds.has(item.id)) {
    errors.push(`${ctx}.id: duplicate item id "${item.id}".`);
  } else {
    seenItemIds.add(item.id);
  }

  if (!VALID_ITEM_TYPES.has(item.type)) {
    errors.push(`${ctx}.type: unsupported type "${item.type}".`);
    return;
  }

  if (!isNonEmptyString(item.skillTag) || !Object.hasOwn(skillTags, item.skillTag)) {
    errors.push(`${ctx}.skillTag: unknown or missing skillTag "${item.skillTag}".`);
  }

  if (item.passageId !== undefined) {
    if (!isNonEmptyString(item.passageId) || !localPassageIds.has(item.passageId)) {
      errors.push(`${ctx}.passageId: references missing passageId "${item.passageId}".`);
    }
    if (item.hintEn !== undefined && !isNonEmptyString(item.hintEn)) {
      errors.push(`${ctx}.hintEn: must be a non-empty string when provided.`);
    }
  }

  if (item.type !== "writing-rubric" && !isNonEmptyString(item.explanation)) {
    errors.push(`${ctx}.explanation: must be a non-empty string.`);
  }

  switch (item.type) {
    case "multiple-choice":
      validateMultipleChoice(errors, item, ctx);
      break;
    case "true-false":
      validateTrueFalse(errors, item, ctx);
      break;
    case "word-order":
      validateWordOrder(errors, item, ctx);
      break;
    case "fill-blank":
      validateFillBlank(errors, item, ctx);
      break;
    case "writing-rubric":
      validateWritingRubric(errors, item, ctx);
      break;
  }
}

function validateDiagnostic(errors, diagnostic, curriculumMeta, seenItemIds, seenPassageIds) {
  if (!isPlainObject(diagnostic)) {
    errors.push("diagnostic: must be a plain object.");
    return;
  }

  const localPassageIds = validatePassages(errors, diagnostic.passages, "diagnostic", seenPassageIds, {
    minCount: 2
  });

  if (!Array.isArray(diagnostic.items)) {
    errors.push("diagnostic.items: must be an array.");
  } else {
    const bucketCounts = { "a1-core": 0, "a2-bridge": 0, "swiss-reading": 0 };
    const referencedPassages = new Set();

    diagnostic.items.forEach((item, idx) => {
      const ctx = `diagnostic.items[${idx}]`;
      validateItem(errors, item, ctx, {
        skillTags: curriculumMeta.skillTags,
        localPassageIds,
        seenItemIds
      });

      if (!isPlainObject(item)) return;
      if (item.type === "writing-rubric") {
        errors.push(`${ctx}: writing-rubric belongs in diagnostic.writingTask, not diagnostic.items.`);
      }
      if (item.passageId && localPassageIds.has(item.passageId)) {
        referencedPassages.add(item.passageId);
      }

      const bucket = item.bucket ?? curriculumMeta.skillTags?.[item.skillTag]?.bucket;
      if (Object.hasOwn(bucketCounts, bucket)) {
        bucketCounts[bucket] += 1;
      } else {
        errors.push(`${ctx}: item resolved to unexpected diagnostic bucket "${bucket}".`);
      }
    });

    if (diagnostic.items.length !== 18) {
      errors.push(`diagnostic.items: expected 18 auto-scored items, found ${diagnostic.items.length}.`);
    }
    for (const [bucket, expected] of Object.entries(EXPECTED_DIAGNOSTIC_BUCKET_COUNTS)) {
      if (bucketCounts[bucket] !== expected) {
        errors.push(`diagnostic.items: bucket "${bucket}" must have ${expected} items, found ${bucketCounts[bucket]}.`);
      }
    }
    if (referencedPassages.size < 2) {
      errors.push(`diagnostic.items: swiss-reading items must span at least 2 distinct passages, found ${referencedPassages.size}.`);
    }
  }

  if (!isPlainObject(diagnostic.writingTask)) {
    errors.push("diagnostic.writingTask: must be a plain object.");
  } else {
    if (diagnostic.writingTask.type !== "writing-rubric") {
      errors.push('diagnostic.writingTask.type: must be "writing-rubric".');
    }
    validateItem(errors, diagnostic.writingTask, "diagnostic.writingTask", {
      skillTags: curriculumMeta.skillTags,
      localPassageIds,
      seenItemIds
    });
  }
}

function validateModule(
  errors,
  mod,
  idx,
  curriculumMeta,
  seenItemIds,
  seenPassageIds,
  seenModuleIds,
  seenGlobalLessonIds
) {
  const mCtx = `modules[${idx}]`;
  if (!isPlainObject(mod)) {
    errors.push(`${mCtx}: must be a plain object.`);
    return;
  }
  if (!isNonEmptyString(mod.id)) {
    errors.push(`${mCtx}.id: must be a non-empty string.`);
    return;
  }
  if (seenModuleIds.has(mod.id)) {
    errors.push(`${mCtx}.id: duplicate module "${mod.id}".`);
    return;
  }
  seenModuleIds.add(mod.id);

  const meta = curriculumMeta.moduleMetaMap.get(mod.id);
  if (!meta) {
    errors.push(`${mCtx}.id: module "${mod.id}" is not registered in curriculum.modules.`);
  }

  if (!Array.isArray(mod.lessons) || mod.lessons.length === 0) {
    errors.push(`${mCtx}.lessons: must be a non-empty array.`);
    return;
  }

  const seenLessonIds = new Set();
  const declaredLessonIds = new Set((meta?.lessons ?? []).map((l) => l.id));
  mod.lessons.forEach((lesson, lIdx) => {
    const lCtx = `${mCtx}.lessons[${lIdx}]`;
    if (!isPlainObject(lesson)) {
      errors.push(`${lCtx}: must be a plain object.`);
      return;
    }
    if (!isNonEmptyString(lesson.id)) {
      errors.push(`${lCtx}.id: must be a non-empty string.`);
    } else if (seenLessonIds.has(lesson.id) || seenGlobalLessonIds.has(lesson.id)) {
      errors.push(`${lCtx}.id: duplicate lesson id "${lesson.id}".`);
    } else {
      seenLessonIds.add(lesson.id);
      seenGlobalLessonIds.add(lesson.id);
      if (declaredLessonIds.size > 0 && !declaredLessonIds.has(lesson.id)) {
        errors.push(`${lCtx}.id: lesson "${lesson.id}" is not declared in curriculum.modules.`);
      }
    }
    if (!isNonEmptyString(lesson.title)) {
      errors.push(`${lCtx}.title: must be a non-empty string.`);
    }

    const localPassageIds = validatePassages(errors, lesson.passages, lCtx, seenPassageIds);

    if (!isPlainObject(lesson.theory)) {
      errors.push(`${lCtx}.theory: must be a plain object.`);
    } else {
      if (!isNonEmptyString(lesson.theory.summary)) {
        errors.push(`${lCtx}.theory.summary: must be a non-empty string.`);
      } else if (countWords(lesson.theory.summary) > 120) {
        errors.push(`${lCtx}.theory.summary: must be <= 120 words.`);
      }
      if (!Array.isArray(lesson.theory.examples) || lesson.theory.examples.length === 0) {
        errors.push(`${lCtx}.theory.examples: must be a non-empty array.`);
      } else {
        checkStringsForEszett(errors, `${lCtx}.theory.examples`, lesson.theory.examples);
      }
      if (!isNonEmptyString(lesson.theory.examTrap)) {
        errors.push(`${lCtx}.theory.examTrap: must be a non-empty string.`);
      }
    }

    for (const stageKey of ["quickCheck", "activeDrill", "microTransfer"]) {
      const stageItems = lesson[stageKey];
      if (!Array.isArray(stageItems) || stageItems.length === 0) {
        errors.push(`${lCtx}.${stageKey}: must be a non-empty array.`);
        continue;
      }
      stageItems.forEach((item, iIdx) => {
        validateItem(errors, item, `${lCtx}.${stageKey}[${iIdx}]`, {
          skillTags: curriculumMeta.skillTags,
          localPassageIds,
          seenItemIds
        });
      });
    }
  });

  if (meta?.lessons) {
    for (const expectedLesson of meta.lessons) {
      if (!seenLessonIds.has(expectedLesson.id)) {
        errors.push(`${mCtx}.lessons: missing lesson "${expectedLesson.id}" declared in curriculum.`);
      }
    }
  }
}

/**
 * Validate curriculum metadata, Day-0 Diagnostic JSON, and active module bundles
 * against structural, pedagogical, and Swiss Standard German rules.
 */
export function validateContentBundle({ curriculum, diagnostic, modules = [] } = {}) {
  const errors = [];
  const curriculumMeta = validateCurriculum(errors, curriculum);
  const seenItemIds = new Set();
  const seenPassageIds = new Set();
  const seenModuleIds = new Set();
  const seenGlobalLessonIds = new Set();

  validateDiagnostic(errors, diagnostic, curriculumMeta, seenItemIds, seenPassageIds);

  if (!Array.isArray(modules)) {
    errors.push("modules: must be an array.");
  } else {
    modules.forEach((mod, idx) => {
      validateModule(
        errors,
        mod,
        idx,
        curriculumMeta,
        seenItemIds,
        seenPassageIds,
        seenModuleIds,
        seenGlobalLessonIds
      );
    });
  }

  return {
    ok: errors.length === 0,
    errors
  };
}
