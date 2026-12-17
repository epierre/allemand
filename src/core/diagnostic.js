import { gradeItem } from "./grading.js";

const TIER_LABELS = {
  strong: "Strong",
  "brush-up": "Brush up",
  focus: "Focus here"
};

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getBucketIds(curriculum) {
  const buckets = curriculum?.buckets;
  if (Array.isArray(buckets)) {
    return buckets.map((b) => b?.id).filter(Boolean);
  }
  if (isPlainObject(buckets)) {
    return Object.keys(buckets);
  }
  return [];
}

function getBucketLabel(curriculum, bucketId) {
  const buckets = curriculum?.buckets;
  if (Array.isArray(buckets)) {
    const found = buckets.find((b) => b?.id === bucketId);
    return found?.label ?? found?.title ?? bucketId;
  }
  if (isPlainObject(buckets)) {
    const entry = buckets[bucketId];
    if (typeof entry === "string") return entry;
    return entry?.label ?? entry?.title ?? bucketId;
  }
  return bucketId;
}

function buildCurriculumMaps(curriculum) {
  const lessonMap = new Map();
  const moduleMap = new Map();
  const modulesRaw = curriculum?.modules;
  const modules = Array.isArray(modulesRaw)
    ? modulesRaw
    : isPlainObject(modulesRaw)
      ? Object.values(modulesRaw)
      : [];

  let lessonOrder = 0;
  modules.forEach((mod, modIdx) => {
    if (!mod || !mod.id) return;
    moduleMap.set(mod.id, { title: mod.title ?? mod.id, order: modIdx });
    for (const lesson of mod.lessons ?? []) {
      if (!lesson || !lesson.id) continue;
      lessonMap.set(lesson.id, {
        title: lesson.title ?? lesson.id,
        order: lessonOrder++
      });
    }
  });

  if (isPlainObject(curriculum?.lessons)) {
    for (const [lessonId, lesson] of Object.entries(curriculum.lessons)) {
      if (!lessonMap.has(lessonId)) {
        lessonMap.set(lessonId, {
          title: lesson?.title ?? lessonId,
          order: lessonOrder++
        });
      }
    }
  }

  return { lessonMap, moduleMap };
}

function formatUserAnswerDisplay(item, userAnswer) {
  if (userAnswer === null || userAnswer === undefined) {
    return "—";
  }

  switch (item?.type) {
    case "multiple-choice": {
      if (typeof userAnswer === "number" && Number.isInteger(userAnswer)) {
        const choice = item.choices?.[userAnswer];
        return choice !== undefined ? String(choice) : "—";
      }
      const text = String(userAnswer).trim();
      return text.length > 0 ? text : "—";
    }
    case "true-false":
      if (userAnswer === true) return "Richtig";
      if (userAnswer === false) return "Falsch";
      return "—";
    case "word-order": {
      if (Array.isArray(userAnswer)) {
        if (userAnswer.length === 0) return "—";
        if (typeof userAnswer[0] === "number") {
          const tokens = item.tokens ?? [];
          const mapped = userAnswer
            .map((idx) => (Number.isInteger(idx) ? tokens[idx] : undefined))
            .filter((token) => token !== undefined);
          return mapped.length > 0 ? mapped.join(" ") : "—";
        }
        const joined = userAnswer.map((token) => String(token ?? "").trim()).filter(Boolean).join(" ");
        return joined.length > 0 ? joined : "—";
      }
      const text = String(userAnswer).trim();
      return text.length > 0 ? text : "—";
    }
    case "fill-blank":
    default: {
      const text = String(userAnswer).trim();
      return text.length > 0 ? text : "—";
    }
  }
}

function scoreWritingCheck(diagnosticData, writingChecks) {
  const normalizedChecks = isPlainObject(writingChecks) ? { ...writingChecks } : {};
  const writingTask = diagnosticData?.writingTask;
  if (writingTask && Array.isArray(writingTask.checklist)) {
    const graded = gradeItem(writingTask, { checks: normalizedChecks });
    return {
      checked: graded.score ?? 0,
      total: graded.total ?? writingTask.checklist.length
    };
  }
  const checked = Object.values(normalizedChecks).filter(Boolean).length;
  return { checked, total: 4 };
}

function computeBucketTiers(bucketScores) {
  const bucketTiers = {};
  for (const [bucketId, score] of Object.entries(bucketScores)) {
    bucketTiers[bucketId] = getBucketTier(score?.correct ?? 0, score?.total ?? 0);
  }
  return bucketTiers;
}

function evaluateDiagnosticItems(diagnosticData, curriculum, resolveAnswer) {
  const answers = {};
  const bucketScores = {};
  for (const bucketId of getBucketIds(curriculum)) {
    bucketScores[bucketId] = { correct: 0, total: 0 };
  }

  const skillMissCounts = {};
  const missedEntries = [];
  const reviewItems = [];

  for (const item of diagnosticData?.items ?? []) {
    const { userAnswer, overrideCorrect } = resolveAnswer(item);
    const graded = gradeItem(item, userAnswer);
    const correct = typeof overrideCorrect === "boolean" ? overrideCorrect : graded.correct;

    answers[item.id] = {
      correct,
      userAnswer: Array.isArray(userAnswer) ? [...userAnswer] : userAnswer
    };

    const bucket = item.bucket ?? curriculum?.skillTags?.[item.skillTag]?.bucket;
    if (bucket) {
      if (!bucketScores[bucket]) {
        bucketScores[bucket] = { correct: 0, total: 0 };
      }
      bucketScores[bucket].total += 1;
      if (correct) {
        bucketScores[bucket].correct += 1;
      }
    }

    if (!correct) {
      if (item.skillTag) {
        skillMissCounts[item.skillTag] = (skillMissCounts[item.skillTag] ?? 0) + 1;
      }
      missedEntries.push({
        itemId: item.id,
        source: "diagnostic",
        skillTag: item.skillTag ?? ""
      });
    }

    reviewItems.push({
      itemId: item.id,
      prompt: item.prompt ?? "",
      correct,
      userAnswer: Array.isArray(userAnswer) ? [...userAnswer] : userAnswer,
      userAnswerDisplay: formatUserAnswerDisplay(item, userAnswer),
      expectedDisplay: graded.expectedDisplay,
      explanation: graded.explanation,
      skillTag: item.skillTag ?? ""
    });
  }

  return { answers, bucketScores, skillMissCounts, missedEntries, reviewItems };
}

/**
 * Map a bucket ratio (correct / total) to a tier badge.
 */
export function getBucketTier(correct, total) {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(correct)) {
    return "focus";
  }
  const ratio = correct / total;
  if (ratio >= 0.8) return "strong";
  if (ratio >= 0.5) return "brush-up";
  return "focus";
}

/**
 * Map missed skill counts to prioritized Module 1 lessons and Pass 2 upcoming modules.
 */
export function buildRecommendations(skillMissCounts, curriculum) {
  const { lessonMap, moduleMap } = buildCurriculumMaps(curriculum);
  const skillTagsMeta = curriculum?.skillTags ?? {};
  const lessonAgg = new Map();
  const pass2Agg = new Map();

  for (const [skillTag, rawCount] of Object.entries(skillMissCounts ?? {})) {
    const missCount = Number(rawCount ?? 0);
    if (!Number.isFinite(missCount) || missCount <= 0) continue;

    const meta = skillTagsMeta[skillTag];
    if (!meta) continue;

    if (meta.recommendedLessonId) {
      const lessonId = meta.recommendedLessonId;
      const info = lessonMap.get(lessonId);
      const existing = lessonAgg.get(lessonId);
      if (existing) {
        existing.missCount += missCount;
        if (missCount > existing.topSkillMissCount) {
          existing.skillTag = skillTag;
          existing.topSkillMissCount = missCount;
        }
      } else {
        lessonAgg.set(lessonId, {
          lessonId,
          title: info?.title ?? lessonId,
          skillTag,
          missCount,
          topSkillMissCount: missCount,
          order: info?.order ?? Number.MAX_SAFE_INTEGER
        });
      }
    }

    if (meta.pass2Module) {
      const moduleId = meta.pass2Module;
      const info = moduleMap.get(moduleId);
      const existing = pass2Agg.get(moduleId);
      if (existing) {
        if (!existing.skillTags.includes(skillTag)) {
          existing.skillTags.push(skillTag);
        }
        existing.totalMisses += missCount;
      } else {
        pass2Agg.set(moduleId, {
          moduleId,
          title: info?.title ?? moduleId,
          skillTags: [skillTag],
          totalMisses: missCount,
          order: info?.order ?? Number.MAX_SAFE_INTEGER
        });
      }
    }
  }

  const module1Lessons = Array.from(lessonAgg.values())
    .sort((a, b) => {
      if (b.missCount !== a.missCount) return b.missCount - a.missCount;
      if (a.order !== b.order) return a.order - b.order;
      return a.lessonId.localeCompare(b.lessonId);
    })
    .map(({ lessonId, title, skillTag, missCount }) => ({
      lessonId,
      title,
      skillTag,
      missCount
    }));

  const pass2Modules = Array.from(pass2Agg.values())
    .sort((a, b) => {
      if (b.totalMisses !== a.totalMisses) return b.totalMisses - a.totalMisses;
      if (a.order !== b.order) return a.order - b.order;
      return a.moduleId.localeCompare(b.moduleId);
    })
    .map(({ moduleId, title, skillTags }) => ({
      moduleId,
      title,
      skillTags
    }));

  return { module1Lessons, pass2Modules };
}

/**
 * Score a freshly completed Day-0 Diagnostic submission.
 */
export function scoreDiagnostic(
  diagnosticData,
  curriculum,
  responsesByItemId = {},
  writingDraft = "",
  writingChecks = {}
) {
  const { answers, bucketScores, skillMissCounts, missedEntries, reviewItems } =
    evaluateDiagnosticItems(diagnosticData, curriculum, (item) => ({
      userAnswer:
        responsesByItemId && Object.hasOwn(responsesByItemId, item.id)
          ? responsesByItemId[item.id]
          : null,
      overrideCorrect: undefined
    }));

  const bucketTiers = computeBucketTiers(bucketScores);
  const normalizedChecks = isPlainObject(writingChecks) ? { ...writingChecks } : {};
  const writingScore = scoreWritingCheck(diagnosticData, normalizedChecks);
  const recommendations = buildRecommendations(skillMissCounts, curriculum);

  return {
    answers,
    bucketScores,
    bucketTiers,
    writingScore,
    writingDraft: String(writingDraft ?? ""),
    writingChecks: normalizedChecks,
    skillMissCounts,
    missedEntries,
    recommendations,
    reviewItems
  };
}

/**
 * Reconstruct a full DiagnosticResult from persisted state.diagnostic.
 */
export function buildResultFromSavedDiagnostic(savedDiagnostic, diagnosticData, curriculum) {
  if (!savedDiagnostic || !isPlainObject(savedDiagnostic)) {
    return null;
  }

  const savedAnswers = isPlainObject(savedDiagnostic.answers) ? savedDiagnostic.answers : {};
  const { answers, bucketScores: computedBucketScores, skillMissCounts, missedEntries, reviewItems } =
    evaluateDiagnosticItems(diagnosticData, curriculum, (item) => {
      const savedEntry = savedAnswers[item.id];
      return {
        userAnswer: savedEntry && Object.hasOwn(savedEntry, "userAnswer") ? savedEntry.userAnswer : null,
        overrideCorrect: typeof savedEntry?.correct === "boolean" ? savedEntry.correct : undefined
      };
    });

  let bucketScores = computedBucketScores;
  if (isPlainObject(savedDiagnostic.bucketScores) && Object.keys(savedDiagnostic.bucketScores).length > 0) {
    bucketScores = {};
    for (const [bucketId, score] of Object.entries(savedDiagnostic.bucketScores)) {
      bucketScores[bucketId] = {
        correct: Number(score?.correct ?? 0),
        total: Number(score?.total ?? 0)
      };
    }
  }

  const bucketTiers = computeBucketTiers(bucketScores);
  const normalizedChecks = isPlainObject(savedDiagnostic.writingChecks)
    ? { ...savedDiagnostic.writingChecks }
    : {};
  const writingScore = scoreWritingCheck(diagnosticData, normalizedChecks);
  const recommendations = buildRecommendations(skillMissCounts, curriculum);

  return {
    answers,
    bucketScores,
    bucketTiers,
    writingScore,
    writingDraft: String(savedDiagnostic.writingDraft ?? ""),
    writingChecks: normalizedChecks,
    skillMissCounts,
    missedEntries,
    recommendations,
    reviewItems
  };
}

/**
 * Format a plain-text Diagnostic Summary suitable for clipboard sharing.
 */
export function formatDiagnosticSummary(result, curriculum) {
  if (!result) return "";

  const lines = ["Day-0 Diagnostic Summary (KDE/fide A2)", ""];

  lines.push("Buckets:");
  for (const [bucketId, score] of Object.entries(result.bucketScores ?? {})) {
    const label = getBucketLabel(curriculum, bucketId);
    const tier = result.bucketTiers?.[bucketId] ?? getBucketTier(score?.correct ?? 0, score?.total ?? 0);
    const tierLabel = TIER_LABELS[tier] ?? tier;
    lines.push(`- ${label} (${bucketId}): ${score?.correct ?? 0}/${score?.total ?? 0} (${tierLabel})`);
  }

  const checked = result.writingScore?.checked ?? 0;
  const total = result.writingScore?.total ?? 4;
  lines.push("", `Writing Self-Check: ${checked}/${total} checks`);

  lines.push("", "Missed Skills:");
  const missedSkills = Object.entries(result.skillMissCounts ?? {});
  if (missedSkills.length === 0) {
    lines.push("- None");
  } else {
    for (const [skillTag, count] of missedSkills) {
      const label = curriculum?.skillTags?.[skillTag]?.label;
      const labelSuffix = label ? ` — ${label}` : "";
      lines.push(`- ${skillTag}${labelSuffix}: ${count} missed`);
    }
  }

  lines.push("", "Recommended Module 1 Lessons:");
  const lessons = result.recommendations?.module1Lessons ?? [];
  if (lessons.length === 0) {
    lines.push("- None");
  } else {
    for (const lesson of lessons) {
      lines.push(`- ${lesson.lessonId}: ${lesson.title} (${lesson.skillTag}, ${lesson.missCount} missed)`);
    }
  }

  const pass2 = result.recommendations?.pass2Modules ?? [];
  if (pass2.length > 0) {
    lines.push("", "Upcoming Pass 2 Modules:");
    for (const mod of pass2) {
      lines.push(`- ${mod.moduleId}: ${mod.title} (${mod.skillTags.join(", ")})`);
    }
  }

  lines.push("", "Writing Draft:", result.writingDraft ? result.writingDraft : "(none)");

  return lines.join("\n");
}
