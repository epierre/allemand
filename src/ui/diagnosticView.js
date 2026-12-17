import {
  buildResultFromSavedDiagnostic,
  formatDiagnosticSummary,
  getBucketTier,
  scoreDiagnostic
} from "../core/diagnostic.js";
import { addMistakes, recordDiagnosticResult } from "../core/storage.js";
import { clear, copyToClipboard, el } from "./dom.js";
import { renderExercise } from "./exerciseRenderer.js";

const TIER_LABELS = {
  strong: "Strong",
  "brush-up": "Brush up",
  focus: "Focus here"
};

function getBucketLabel(curriculum, bucketId) {
  const buckets = curriculum?.buckets;
  if (Array.isArray(buckets)) {
    return buckets.find((b) => b?.id === bucketId)?.label ?? bucketId;
  }
  return buckets?.[bucketId]?.label ?? bucketId;
}

function getOrderedBucketIds(curriculum, bucketScores) {
  const buckets = curriculum?.buckets;
  const declared = Array.isArray(buckets)
    ? buckets.map((b) => b?.id).filter(Boolean)
    : buckets && typeof buckets === "object"
      ? Object.keys(buckets)
      : [];
  const seen = new Set(declared);
  for (const key of Object.keys(bucketScores ?? {})) {
    if (!seen.has(key)) {
      declared.push(key);
      seen.add(key);
    }
  }
  return declared;
}

function getSkillLabel(curriculum, skillTag) {
  return curriculum?.skillTags?.[skillTag]?.label ?? skillTag;
}

function findFirstActiveLesson(content) {
  const activeModules = Array.isArray(content?.modules) ? content.modules : [];
  for (const mod of activeModules) {
    if (Array.isArray(mod?.lessons) && mod.lessons.length > 0) {
      return mod.lessons[0];
    }
  }
  const curriculumModules = Array.isArray(content?.curriculum?.modules)
    ? content.curriculum.modules
    : [];
  for (const mod of curriculumModules) {
    if (mod?.status === "active" && Array.isArray(mod.lessons) && mod.lessons.length > 0) {
      return mod.lessons[0];
    }
  }
  return null;
}

function buildDiagnosticPassageMap(content) {
  const map = new Map();
  for (const passage of content?.diagnostic?.passages ?? []) {
    if (passage?.id) {
      map.set(passage.id, passage);
    }
  }
  return map;
}

function openExitConfirmModal(hostContainer, triggerEl, onConfirmExit) {
  let backdrop = null;

  function closeModal() {
    if (typeof document !== "undefined") {
      document.removeEventListener("keydown", onKeydown);
    }
    if (backdrop && backdrop.parentNode) {
      backdrop.parentNode.removeChild(backdrop);
    }
    triggerEl?.focus?.();
  }

  function onKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
    }
  }

  const stayBtn = el(
    "button",
    { type: "button", className: "btn btn--secondary", onClick: closeModal },
    "Continue Diagnostic"
  );
  const leaveBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn--danger",
      onClick: () => {
        closeModal();
        onConfirmExit();
      }
    },
    "Exit to Home"
  );

  const dialog = el(
    "div",
    {
      className: "modal-dialog stack",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": "diag-exit-title"
    },
    el("h2", { id: "diag-exit-title", className: "section-title" }, "Leave Day-0 Diagnostic?"),
    el(
      "p",
      { className: "muted" },
      "Your current diagnostic answers are not saved until you finish the final step. Previously saved results stay untouched."
    ),
    el("div", { className: "row-between" }, stayBtn, leaveBtn)
  );

  backdrop = el(
    "div",
    {
      className: "modal-backdrop",
      onClick: (event) => {
        if (event.target === backdrop) {
          closeModal();
        }
      }
    },
    dialog
  );

  hostContainer.appendChild(backdrop);
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", onKeydown);
  }
  stayBtn.focus();
}

function renderIntroMode(container, diagnosticData, { onStart, onBackHome }) {
  const itemCount = Array.isArray(diagnosticData?.items) ? diagnosticData.items.length : 0;
  const hasWriting = Boolean(diagnosticData?.writingTask);

  const header = el(
    "div",
    { className: "runner-topbar" },
    el(
      "div",
      { className: "row-between" },
      el("h1", { className: "page-title" }, "Day-0 Diagnostic"),
      el(
        "button",
        { type: "button", className: "btn btn--ghost btn--sm", onClick: onBackHome },
        "Back to Home"
      )
    )
  );

  const card = el(
    "section",
    { className: "card card--hero stack", "aria-label": "Day-0 Diagnostic introduction" },
    el("span", { className: "pill pill--recommended" }, "Low-Pressure Baseline · ~12 min"),
    el("h2", { className: "section-title" }, diagnosticData?.title || "Day-0 Diagnostic (A1 → A2)"),
    el(
      "p",
      { className: "muted" },
      "This is not a pass/fail exam — it simply maps what you already know and which Module 1 lessons to prioritize first."
    ),
    el(
      "ul",
      { className: "writing-bullets" },
      el(
        "li",
        null,
        `${itemCount} quick auto-scored questions starting at A1 and stepping up to A2 (grammar + Swiss everyday notices)`
      ),
      hasWriting
        ? el("li", null, "1 short ~30-word Swiss message with a 4-point self-check rubric")
        : null,
      el(
        "li",
        null,
        "Straight-through flow with no mid-test interruptions — full explanations and your action plan appear at the end"
      )
    ),
    el(
      "div",
      { className: "stack-sm" },
      el(
        "button",
        { type: "button", className: "btn btn--primary btn--block", onClick: onStart },
        "Start Diagnostic"
      ),
      el(
        "button",
        { type: "button", className: "btn btn--ghost btn--block", onClick: onBackHome },
        "Back to Home"
      )
    )
  );

  container.appendChild(el("div", { className: "stack-lg" }, header, card));
}

function renderBucketSection(result, curriculum) {
  const bucketIds = getOrderedBucketIds(curriculum, result.bucketScores);

  const bucketCards = bucketIds.map((bucketId) => {
    const score = result.bucketScores?.[bucketId] ?? { correct: 0, total: 0 };
    const correct = Number(score.correct ?? 0);
    const total = Number(score.total ?? 0);
    const tier = result.bucketTiers?.[bucketId] ?? getBucketTier(correct, total);
    const tierLabel = TIER_LABELS[tier] ?? tier;
    const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
    const label = getBucketLabel(curriculum, bucketId);

    return el(
      "div",
      { className: "stack-sm" },
      el(
        "div",
        { className: "row-between" },
        el("strong", null, label),
        el(
          "div",
          { className: "row" },
          el("span", { className: "muted" }, `${correct}/${total} (${pct}%)`),
          el("span", { className: `pill pill--${tier}` }, tierLabel)
        )
      ),
      el(
        "div",
        {
          className: "progress-track",
          role: "progressbar",
          "aria-label": `${label} score`,
          "aria-valuemin": "0",
          "aria-valuemax": String(total),
          "aria-valuenow": String(correct)
        },
        el("div", {
          className: `progress-fill progress-fill--${tier}`,
          style: { width: `${pct}%` }
        })
      )
    );
  });

  const writing = result.writingScore ?? { checked: 0, total: 4 };
  const writingDetails = el(
    "details",
    { className: "hint-toggle" },
    el("summary", { className: "hint-toggle__summary" }, "View saved writing draft"),
    el(
      "div",
      { className: "hint-toggle__body stack-sm" },
      el(
        "p",
        { className: "model-answer-text" },
        result.writingDraft?.trim()
          ? result.writingDraft
          : "(No typed draft saved — self-checked from paper draft)"
      )
    )
  );

  return el(
    "section",
    { className: "card card--hero stack", "aria-label": "Diagnostic score breakdown" },
    el(
      "div",
      { className: "stack-sm" },
      el("h2", { className: "section-title" }, "Your Diagnostic Map"),
      el(
        "p",
        { className: "muted" },
        "Strong (≥ 80%), Brush up (50–79%), Focus here (< 50%). Writing is tracked separately."
      )
    ),
    el("div", { className: "stack" }, bucketCards),
    el(
      "div",
      { className: "curriculum-item" },
      el(
        "div",
        { className: "stack-sm" },
        el("strong", null, "Mini-Writing Self-Check"),
        el("span", { className: "muted" }, "Reported separately from the auto-scored items")
      ),
      el("span", { className: "pill" }, `${writing.checked} / ${writing.total} checks`)
    ),
    writingDetails
  );
}

function renderActionPlanSection(result, curriculum, content, navigate) {
  const m1Recs = result.recommendations?.module1Lessons ?? [];
  const pass2Recs = result.recommendations?.pass2Modules ?? [];

  const m1Node =
    m1Recs.length > 0
      ? el(
          "div",
          { className: "curriculum-list" },
          m1Recs.map((rec) => {
            const missText = rec.missCount === 1 ? "1 missed item" : `${rec.missCount} missed items`;
            return el(
              "div",
              { className: "curriculum-item" },
              el(
                "div",
                { className: "stack-sm" },
                el("strong", null, rec.title),
                el(
                  "span",
                  { className: "muted" },
                  `${getSkillLabel(curriculum, rec.skillTag)} · ${missText}`
                )
              ),
              el(
                "button",
                {
                  type: "button",
                  className: "btn btn--secondary btn--sm",
                  onClick: () => navigate("lesson", { lessonId: rec.lessonId })
                },
                "Start Lesson"
              )
            );
          })
        )
      : el(
          "p",
          { className: "muted" },
          "Zero Module 1 core gaps missed! Start at Lesson 1 or pick any Module 1 lesson from Home."
        );

  const pass2Node =
    pass2Recs.length > 0
      ? el(
          "div",
          { className: "curriculum-list" },
          pass2Recs.map((mod) =>
            el(
              "div",
              { className: "curriculum-item" },
              el(
                "div",
                { className: "stack-sm" },
                el("strong", null, mod.title),
                el(
                  "span",
                  { className: "muted" },
                  `Focus skills: ${mod.skillTags
                    .map((tag) => getSkillLabel(curriculum, tag))
                    .join(", ")}`
                )
              ),
              el("span", { className: "pill pill--upcoming" }, "Pass 2")
            )
          )
        )
      : el(
          "p",
          { className: "muted" },
          "No urgent Pass 2 gaps flagged yet — Modules 2–6 will be ready in Pass 2."
        );

  const topRec = m1Recs[0] ?? null;
  const fallbackLesson = findFirstActiveLesson(content);
  const primaryLesson = topRec
    ? { id: topRec.lessonId, title: topRec.title, isRec: true }
    : fallbackLesson
      ? { id: fallbackLesson.id, title: fallbackLesson.title, isRec: false }
      : null;

  return el(
    "section",
    { className: "card stack", "aria-label": "Personalized action plan" },
    el("h2", { className: "section-title" }, "Personalized Action Plan"),
    el("div", { className: "stack-sm" }, el("strong", null, "Priority Module 1 Lessons"), m1Node),
    el("div", { className: "stack-sm" }, el("strong", null, "Pass 2 Module Preview"), pass2Node),
    primaryLesson
      ? el(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--block",
            onClick: () => navigate("lesson", { lessonId: primaryLesson.id })
          },
          primaryLesson.isRec
            ? `Start Priority Lesson: ${primaryLesson.title}`
            : `Start Module 1: ${primaryLesson.title}`
        )
      : el(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--block",
            onClick: () => navigate("home")
          },
          "Back to Home"
        )
  );
}

function renderAnswerReviewSection(result, curriculum) {
  const indexedItems = (result.reviewItems ?? []).map((entry, idx) => ({
    ...entry,
    number: idx + 1
  }));
  const missedItems = indexedItems.filter((entry) => !entry.correct);
  let filter = missedItems.length > 0 ? "missed" : "all";

  const missedBtn = el("button", { type: "button", className: "btn btn--sm" }, `Missed (${missedItems.length})`);
  const allBtn = el("button", { type: "button", className: "btn btn--sm" }, `All (${indexedItems.length})`);
  const listHost = el("div", { className: "stack-sm" });

  function syncReview() {
    missedBtn.className = filter === "missed" ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm";
    missedBtn.setAttribute("aria-pressed", String(filter === "missed"));
    allBtn.className = filter === "all" ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm";
    allBtn.setAttribute("aria-pressed", String(filter === "all"));

    clear(listHost);
    const visible = filter === "missed" ? missedItems : indexedItems;
    if (visible.length === 0) {
      listHost.appendChild(
        el("p", { className: "muted" }, `No missed questions — all ${indexedItems.length} auto-scored items were answered correctly!`)
      );
      return;
    }

    for (const item of visible) {
      listHost.appendChild(
        el(
          "article",
          {
            className: `review-item stack-sm ${
              item.correct ? "review-item--correct" : "review-item--missed"
            }`
          },
          el(
            "div",
            { className: "row-between" },
            el(
              "div",
              { className: "row" },
              el("strong", null, `Question ${item.number}`),
              el(
                "span",
                { className: item.correct ? "pill pill--strong" : "pill pill--focus" },
                item.correct ? "Correct" : "Missed"
              )
            ),
            item.skillTag
              ? el("span", { className: "pill" }, getSkillLabel(curriculum, item.skillTag))
              : null
          ),
          el("p", null, item.prompt),
          el("p", { className: "muted" }, `Your answer: ${item.userAnswerDisplay}`),
          !item.correct
            ? el("p", { className: "muted" }, `Correct answer: ${item.expectedDisplay}`)
            : null,
          item.explanation ? el("p", null, item.explanation) : null
        )
      );
    }
  }

  missedBtn.addEventListener("click", () => {
    filter = "missed";
    syncReview();
  });
  allBtn.addEventListener("click", () => {
    filter = "all";
    syncReview();
  });

  syncReview();

  return el(
    "section",
    { className: "card stack", "aria-label": "Answer review" },
    el(
      "details",
      { className: "hint-toggle" },
      el(
        "summary",
        { className: "hint-toggle__summary" },
        `Answer Review (${missedItems.length} missed · ${indexedItems.length} total)`
      ),
      el(
        "div",
        { className: "hint-toggle__body stack" },
        el(
          "div",
          { className: "row", role: "group", "aria-label": "Filter diagnostic review items" },
          missedBtn,
          allBtn
        ),
        listHost
      )
    )
  );
}

function renderResultsMode(container, result, content, { onRetake, onBackHome, navigate }) {
  const curriculum = content?.curriculum;

  const header = el(
    "div",
    { className: "runner-topbar" },
    el(
      "div",
      { className: "row-between" },
      el("h1", { className: "page-title" }, "Day-0 Diagnostic Results"),
      el(
        "button",
        { type: "button", className: "btn btn--ghost btn--sm", onClick: onBackHome },
        "Back to Home"
      )
    )
  );

  const copyStatusEl = el("div", {
    className: "toast-status",
    role: "status",
    "aria-live": "polite",
    hidden: true
  });
  const fallbackBox = el("div", { className: "stack-sm", hidden: true });

  const copySummaryBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn--secondary",
      onClick: async () => {
        const summaryText = formatDiagnosticSummary(result, curriculum);
        const copied = await copyToClipboard(summaryText);
        copyStatusEl.hidden = false;
        if (copied) {
          copyStatusEl.textContent = "Diagnostic summary copied to clipboard!";
          fallbackBox.hidden = true;
          clear(fallbackBox);
        } else {
          copyStatusEl.textContent = "Clipboard unavailable — copy your summary below:";
          clear(fallbackBox);
          fallbackBox.hidden = false;
          fallbackBox.appendChild(
            el("textarea", {
              className: "code-input",
              readOnly: true,
              value: summaryText,
              "aria-label": "Diagnostic summary text"
            })
          );
        }
      }
    },
    "Copy Diagnostic Summary"
  );

  const shareCard = el(
    "section",
    { className: "card stack-sm", "aria-label": "Share or retake diagnostic" },
    el("h2", { className: "section-title" }, "Save or Share Summary"),
    el(
      "p",
      { className: "muted" },
      "Copy your bucket scores, missed skills, and writing draft to share for Pass 2 module tailoring."
    ),
    el(
      "div",
      { className: "row" },
      copySummaryBtn,
      el(
        "button",
        { type: "button", className: "btn btn--ghost", onClick: onRetake },
        "Retake Diagnostic"
      )
    ),
    copyStatusEl,
    fallbackBox
  );

  container.appendChild(
    el(
      "div",
      { className: "stack-lg" },
      header,
      renderBucketSection(result, curriculum),
      renderActionPlanSection(result, curriculum, content, navigate),
      renderAnswerReviewSection(result, curriculum),
      shareCard
    )
  );
}

/**
 * Render the Day-0 Diagnostic view (intro, 19-step straight-through runner, or results)
 * into container using the shared ctx contract.
 */
export function renderDiagnosticView(container, ctx, options = {}) {
  const { content, updateState, navigate } = ctx;
  const diagnosticData = content?.diagnostic ?? { items: [], writingTask: null };
  const curriculum = content?.curriculum;
  const passageMap = buildDiagnosticPassageMap(content);

  let currentState = ctx.state;
  const requestedView = options?.initialView ?? "intro";
  let mode = requestedView;
  let currentStep = 0;
  let responsesByItemId = {};
  let writingDraft = "";
  let writingChecks = {};
  let activeResult = null;

  if (mode === "results") {
    activeResult = buildResultFromSavedDiagnostic(
      currentState?.diagnostic,
      diagnosticData,
      curriculum
    );
    if (!activeResult) {
      mode = "intro";
    }
  } else if (mode !== "run") {
    mode = "intro";
  }

  function completeDiagnostic() {
    const result = scoreDiagnostic(
      diagnosticData,
      curriculum,
      responsesByItemId,
      writingDraft,
      writingChecks
    );
    let nextState = recordDiagnosticResult(currentState, {
      completedAt: new Date().toISOString(),
      answers: result.answers,
      bucketScores: result.bucketScores,
      writingDraft: result.writingDraft,
      writingChecks: result.writingChecks
    });
    nextState = addMistakes(nextState, result.missedEntries);
    currentState = nextState;
    updateState(nextState);
    activeResult = result;
    mode = "results";
    render();
  }

  function renderRunMode() {
    const items = Array.isArray(diagnosticData?.items) ? diagnosticData.items : [];
    const writingTask = diagnosticData?.writingTask ?? null;
    const totalSteps = items.length + (writingTask ? 1 : 0);

    if (totalSteps === 0) {
      completeDiagnostic();
      return;
    }

    const isWritingStep = Boolean(writingTask) && currentStep >= items.length;
    const currentItem = isWritingStep ? writingTask : items[currentStep];
    const stepNum = currentStep + 1;
    const pct = Math.round((stepNum / totalSteps) * 100);
    const bucketId =
      currentItem?.bucket ?? curriculum?.skillTags?.[currentItem?.skillTag]?.bucket ?? null;
    const sectionBadge = isWritingStep
      ? "Writing Self-Check"
      : bucketId
        ? getBucketLabel(curriculum, bucketId)
        : "Diagnostic";

    const exitBtn = el(
      "button",
      {
        type: "button",
        className: "btn btn--ghost btn--sm",
        onClick: () => {
          const hasProgress = currentStep > 0 || Object.keys(responsesByItemId).length > 0;
          if (!hasProgress) {
            navigate("home");
            return;
          }
          openExitConfirmModal(container, exitBtn, () => navigate("home"));
        }
      },
      "Exit"
    );

    const topbar = el(
      "div",
      { className: "runner-topbar" },
      el(
        "div",
        { className: "row-between" },
        el("strong", null, "Day-0 Diagnostic"),
        exitBtn
      ),
      el(
        "div",
        { className: "row-between" },
        el("span", { className: "muted" }, `Step ${stepNum} of ${totalSteps}`),
        el("span", { className: "pill" }, sectionBadge)
      ),
      el(
        "div",
        {
          className: "progress-track",
          role: "progressbar",
          "aria-label": "Diagnostic progress",
          "aria-valuemin": "0",
          "aria-valuemax": String(totalSteps),
          "aria-valuenow": String(stepNum)
        },
        el("div", {
          className: "progress-fill",
          style: { width: `${pct}%` }
        })
      )
    );

    const exerciseHost = el("div");
    container.appendChild(el("div", { className: "stack-lg" }, topbar, exerciseHost));

    const passage = currentItem?.passageId
      ? content?.passageIndex?.[currentItem.passageId] ??
        passageMap.get(currentItem.passageId) ??
        null
      : null;

    const rendered = renderExercise(exerciseHost, currentItem, {
      passage,
      submitLabel: isWritingStep
        ? "Finish & See Results"
        : stepNum === totalSteps
          ? "Finish & See Results"
          : "Next Question",
      initialDraft: isWritingStep ? writingDraft : "",
      initialChecks: isWritingStep ? writingChecks : {},
      onSubmit: (answer) => {
        if (isWritingStep) {
          writingDraft = String(answer?.draft ?? "");
          writingChecks = { ...(answer?.checks ?? {}) };
          completeDiagnostic();
          return;
        }
        responsesByItemId[currentItem.id] = Array.isArray(answer) ? [...answer] : answer;
        currentStep += 1;
        if (currentStep >= totalSteps) {
          completeDiagnostic();
          return;
        }
        render(true);
      }
    });

    return rendered;
  }

  function resetRunSession() {
    currentStep = 0;
    responsesByItemId = {};
    writingDraft = "";
    writingChecks = {};
  }

  function render(shouldFocus = false) {
    clear(container);

    if (mode === "intro") {
      renderIntroMode(container, diagnosticData, {
        onStart: () => {
          resetRunSession();
          mode = "run";
          render(true);
        },
        onBackHome: () => navigate("home")
      });
      return;
    }

    if (mode === "run") {
      const rendered = renderRunMode();
      if (shouldFocus) {
        rendered?.focusPrimary?.();
      }
      return;
    }

    renderResultsMode(container, activeResult, content, {
      onRetake: () => {
        resetRunSession();
        mode = "intro";
        render();
      },
      onBackHome: () => navigate("home"),
      navigate
    });
  }

  render(mode === "run");
}
