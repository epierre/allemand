import {
  acknowledgeRevealedItem,
  createDrillSession,
  getCurrentItem,
  isSessionComplete,
  submitDrillAnswer
} from "../core/session.js";
import { addMistakes, recordLessonResult } from "../core/storage.js";
import { clear, el } from "./dom.js";
import { renderExercise } from "./exerciseRenderer.js";

const STAGES = [
  { id: "theory", label: "Rule" },
  { id: "quickCheck", label: "Quick Check" },
  { id: "activeDrill", label: "Drill" },
  { id: "microTransfer", label: "Transfer" }
];

const STAGE_TITLES = {
  quickCheck: "Stage 2 · Quick Check",
  activeDrill: "Stage 3 · Active Drill",
  microTransfer: "Stage 4 · Micro-Transfer"
};

function collectActiveLessons(content) {
  const activeModules = Array.isArray(content?.modules) ? content.modules : [];
  const lessons = [];
  for (const mod of activeModules) {
    for (const lesson of mod?.lessons ?? []) {
      if (!lesson?.id) continue;
      lessons.push({
        ...lesson,
        moduleId: mod.id ?? ""
      });
    }
  }
  return lessons;
}

function findLesson(content, lessonId) {
  if (!lessonId) return null;
  if (content?.lessonsById && Object.hasOwn(content.lessonsById, lessonId)) {
    return content.lessonsById[lessonId];
  }
  return collectActiveLessons(content).find((lesson) => lesson.id === lessonId) ?? null;
}

function findNextLesson(content, lessonId) {
  const activeLessons = collectActiveLessons(content);
  const idx = activeLessons.findIndex((lesson) => lesson.id === lessonId);
  if (idx === -1 || idx + 1 >= activeLessons.length) {
    return null;
  }
  return activeLessons[idx + 1];
}

function resolvePassage(content, lessonPassagesMap, item) {
  if (!item?.passageId) return null;
  if (content?.passageIndex && Object.hasOwn(content.passageIndex, item.passageId)) {
    return content.passageIndex[item.passageId];
  }
  return lessonPassagesMap.get(item.passageId) ?? null;
}

function formatDuration(durationSec) {
  const safeSec = Math.max(0, Math.round(Number(durationSec) || 0));
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${mins}m ${secs}s`;
}

function renderTheoryBody(theory, { headingTag = "h2" } = {}) {
  const examples = Array.isArray(theory?.examples) ? theory.examples : [];
  const titleText = theory?.title || "Core Rule";

  return el(
    "div",
    { className: "theory-card" },
    el(headingTag, { className: "section-title" }, titleText),
    theory?.summary ? el("p", null, theory.summary) : null,
    examples.length > 0
      ? el(
          "ul",
          { className: "example-list" },
          examples.map((ex) =>
            el(
              "li",
              { className: "example-item stack-sm" },
              el("strong", null, ex.de ?? ""),
              ex.en ? el("span", { className: "muted" }, ex.en) : null,
              ex.highlight ? el("span", { className: "example-highlight" }, ex.highlight) : null
            )
          )
        )
      : null,
    theory?.examTrap
      ? el(
          "div",
          { className: "exam-trap stack-sm" },
          el("strong", null, "KDE / fide Exam Trap"),
          el("p", { style: { marginBottom: "0" } }, theory.examTrap)
        )
      : null
  );
}

function openOverlayDialog({
  hostContainer,
  backdropClass,
  panelClass,
  titleId,
  titleText,
  triggerEl,
  buildBody,
  headerAction
}) {
  let backdrop = null;

  function closeDialog() {
    if (typeof document !== "undefined") {
      document.removeEventListener("keydown", onKeydown);
    }
    if (backdrop && backdrop.parentNode) {
      backdrop.parentNode.removeChild(backdrop);
    }
    triggerEl?.focus?.();
  }

  function onKeydown(event) {
    if (backdrop && !backdrop.parentNode) {
      document.removeEventListener("keydown", onKeydown);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      closeDialog();
    }
  }

  const bodyNodes = buildBody({ closeDialog });
  const headerNode = headerAction
    ? el(
        "div",
        { className: "row-between" },
        el("h2", { id: titleId, className: "section-title", style: { marginBottom: "0" } }, titleText),
        headerAction({ closeDialog })
      )
    : el("h2", { id: titleId, className: "section-title" }, titleText);

  const panel = el(
    "div",
    {
      className: `${panelClass} stack`,
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId
    },
    headerNode,
    ...bodyNodes
  );

  backdrop = el(
    "div",
    {
      className: backdropClass,
      onClick: (event) => {
        if (event.target === backdrop) {
          closeDialog();
        }
      }
    },
    panel
  );

  hostContainer.appendChild(backdrop);
  if (typeof document !== "undefined") {
    document.addEventListener("keydown", onKeydown);
  }

  const firstFocusable = panel.querySelector("button, textarea, input");
  firstFocusable?.focus?.();
}

function openRuleDrawer(hostContainer, theory, triggerEl) {
  openOverlayDialog({
    hostContainer,
    backdropClass: "drawer-backdrop",
    panelClass: "drawer-panel",
    titleId: "lesson-rule-drawer-title",
    titleText: "Rule Reference",
    triggerEl,
    headerAction: ({ closeDialog }) =>
      el(
        "button",
        {
          type: "button",
          className: "btn btn--ghost btn--sm",
          onClick: closeDialog
        },
        "Close"
      ),
    buildBody({ closeDialog }) {
      return [
        renderTheoryBody(theory, { headingTag: "h3" }),
        el(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--block",
            onClick: closeDialog
          },
          "Back to Exercise"
        )
      ];
    }
  });
}

function openExitConfirmModal(hostContainer, triggerEl, onConfirmExit) {
  openOverlayDialog({
    hostContainer,
    backdropClass: "modal-backdrop",
    panelClass: "modal-dialog",
    titleId: "lesson-exit-title",
    titleText: "Leave Unfinished Lesson?",
    triggerEl,
    buildBody({ closeDialog }) {
      return [
        el(
          "p",
          { className: "muted" },
          "Your current lesson progress and Mistake Bank updates are saved once you finish Stage 4."
        ),
        el(
          "div",
          { className: "row-between" },
          el(
            "button",
            {
              type: "button",
              className: "btn btn--secondary",
              onClick: closeDialog
            },
            "Continue Lesson"
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn btn--danger",
              onClick: () => {
                closeDialog();
                onConfirmExit();
              }
            },
            "Exit to Home"
          )
        )
      ];
    }
  });
}

function renderTopBar({ lesson, stage, session, current, onOpenRule, onExit }) {
  const stageIdx =
    stage === "summary"
      ? STAGES.length
      : Math.max(0, STAGES.findIndex((entry) => entry.id === stage));

  const isInDrillStage = stage !== "theory" && stage !== "summary";

  const reviewBtn = isInDrillStage
    ? el(
        "button",
        {
          type: "button",
          className: "btn btn--secondary btn--sm",
          onClick: (event) => onOpenRule(event.currentTarget)
        },
        "Review Rule"
      )
    : null;

  const exitBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn--ghost btn--sm",
      onClick: (event) => onExit(event.currentTarget)
    },
    stage === "summary" ? "Back to Home" : "Exit"
  );

  const stagePills = el(
    "div",
    { className: "stage-pills", role: "list", "aria-label": "Lesson stages" },
    STAGES.map((entry, idx) => {
      let cls = "stage-pill";
      if (idx < stageIdx) cls += " stage-pill--done";
      else if (idx === stageIdx) cls += " stage-pill--active";
      return el(
        "span",
        {
          className: cls,
          role: "listitem",
          "aria-current": idx === stageIdx ? "step" : null
        },
        entry.label
      );
    })
  );

  let progressBlock = null;
  if (isInDrillStage && session && current) {
    const total = Math.max(1, session.firstTryTotal);
    const doneMain = session.firstTrySeen.size;
    const stepNum = current.isRetryRound ? total : Math.min(total, doneMain + 1);
    const pct = current.isRetryRound
      ? Math.round(((total - Math.min(total, current.remainingInRound)) / total) * 100)
      : Math.round((stepNum / total) * 100);

    const statusLeft = current.isRetryRound
      ? el(
          "span",
          { className: "pill pill--focus" },
          `Retry Round · ${current.remainingInRound} left`
        )
      : el(
          "span",
          { className: "muted" },
          `${STAGE_TITLES[stage] ?? "Practice"} · Item ${stepNum} of ${total}`
        );

    const statusRight = current.isRetryRound
      ? el("span", { className: "muted" }, "Clear missed items to finish")
      : el("span", { className: "muted" }, `${current.remainingInRound} left`);

    progressBlock = el(
      "div",
      { className: "stack-sm" },
      el("div", { className: "row-between" }, statusLeft, statusRight),
      el(
        "div",
        {
          className: "progress-track",
          role: "progressbar",
          "aria-label": STAGE_TITLES[stage] ?? "Stage progress",
          "aria-valuemin": "0",
          "aria-valuemax": String(total),
          "aria-valuenow": String(current.isRetryRound ? total - Math.min(total, current.remainingInRound) : stepNum)
        },
        el("div", {
          className: current.isRetryRound ? "progress-fill progress-fill--focus" : "progress-fill",
          style: { width: `${Math.max(8, pct)}%` }
        })
      )
    );
  }

  return el(
    "div",
    { className: "runner-topbar" },
    el(
      "div",
      { className: "row-between" },
      el("h1", { className: "page-title" }, lesson.title ?? "Lesson"),
      el("div", { className: "row" }, reviewBtn, exitBtn)
    ),
    stagePills,
    progressBlock
  );
}

function renderFeedbackBanner({ step, item, enableRetry, isRetryRound, onContinue }) {
  const { result, mustAcknowledgeReveal } = step;

  let bannerClass = "feedback-banner";
  let titleText = "";
  let detailNode = null;
  let buttonLabel = "Next";

  if (mustAcknowledgeReveal) {
    bannerClass += " feedback-banner--reveal";
    titleText = "Answer Revealed";
    buttonLabel = "I've got it — Continue";
    detailNode = el(
      "div",
      { className: "stack-sm" },
      el("p", { className: "feedback-banner__body" }, el("strong", null, "Exact answer: "), result.expectedDisplay || "—"),
      item?.cue ? el("p", { className: "feedback-banner__body" }, el("strong", null, "Rule cue: "), item.cue) : null,
      result.explanation ? el("p", { className: "feedback-banner__body" }, result.explanation) : null
    );
  } else if (result.correct) {
    bannerClass += " feedback-banner--success";
    titleText = isRetryRound ? "Cleared on retry!" : "Correct!";
    detailNode = el(
      "div",
      { className: "stack-sm" },
      item?.type === "word-order" && result.expectedDisplay
        ? el("p", { className: "feedback-banner__body" }, el("strong", null, result.expectedDisplay))
        : null,
      result.explanation ? el("p", { className: "feedback-banner__body" }, result.explanation) : null
    );
  } else {
    bannerClass += " feedback-banner--error";
    if (!enableRetry) {
      titleText = "Not quite";
      detailNode = el(
        "div",
        { className: "stack-sm" },
        result.expectedDisplay
          ? el("p", { className: "feedback-banner__body" }, el("strong", null, "Correct answer: "), result.expectedDisplay)
          : null,
        result.explanation ? el("p", { className: "feedback-banner__body" }, result.explanation) : null
      );
    } else {
      // Keep expectedDisplay and explanation hidden before the 2-miss reveal guard so the retry round tests recall.
      titleText = isRetryRound
        ? "Not quite — one more try coming up"
        : "Not quite — queued for Retry Round";
      const recallNudge = isRetryRound
        ? 'Check "Review Rule" above if needed — you have one more try before the answer is revealed.'
        : 'You will see this item again in the Retry Round. Check "Review Rule" above if you want a refresher.';
      detailNode = el(
        "div",
        { className: "stack-sm" },
        item?.cue ? el("p", { className: "feedback-banner__body" }, el("strong", null, "Rule cue: "), item.cue) : null,
        el("p", { className: "feedback-banner__body" }, recallNudge)
      );
    }
  }

  const continueBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn--primary btn--block",
      onClick: onContinue
    },
    buttonLabel
  );

  const bannerEl = el(
    "section",
    {
      className: bannerClass,
      role: mustAcknowledgeReveal ? "alert" : "status",
      "aria-live": "polite"
    },
    el("strong", null, titleText),
    detailNode,
    continueBtn
  );

  return { bannerEl, continueBtn };
}

function renderSummaryScreen({
  lesson,
  nextLesson,
  firstTryCorrect,
  firstTryTotal,
  retryCleared,
  durationSec,
  missedCount,
  writingResult,
  onNextLesson,
  onHome
}) {
  const pct = firstTryTotal > 0 ? Math.round((firstTryCorrect / firstTryTotal) * 100) : null;
  const accuracyText = pct !== null ? `${pct}%` : "—";
  const accuracySub = firstTryTotal > 0 ? `${firstTryCorrect} / ${firstTryTotal} first-try` : "Self-checked writing";

  return el(
    "section",
    { className: "card card--hero stack", "aria-label": "Lesson complete summary" },
    el(
      "div",
      { className: "stack-sm" },
      el("span", { className: "pill pill--done" }, "Lesson Complete"),
      el("h2", { className: "section-title" }, lesson.title ?? "Lesson Complete"),
      el(
        "p",
        { className: "muted" },
        missedCount > 0
          ? "Saved your progress and added missed items to the Mistake Bank for quick review."
          : "Saved your progress with zero items added to the Mistake Bank."
      )
    ),
    el(
      "div",
      { className: "grid-2" },
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "First-Try Accuracy"),
        el("strong", { className: "page-title" }, accuracyText),
        el("span", { className: "muted" }, accuracySub)
      ),
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Retry Items Cleared"),
        el("strong", { className: "page-title" }, String(retryCleared)),
        el("span", { className: "muted" }, retryCleared === 1 ? "item cleared" : "items cleared")
      ),
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Elapsed Time"),
        el("strong", { className: "page-title" }, formatDuration(durationSec)),
        el("span", { className: "muted" }, "Stage 1–4 pace")
      ),
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Mistake Bank Added"),
        el("strong", { className: "page-title" }, String(missedCount)),
        el("span", { className: "muted" }, missedCount === 1 ? "item due for review" : "items due for review")
      )
    ),
    writingResult
      ? el(
          "div",
          { className: "curriculum-item" },
          el(
            "div",
            { className: "stack-sm" },
            el("strong", null, "Writing Self-Check"),
            el("span", { className: "muted" }, "Reported separately from auto-scored drills")
          ),
          el("span", { className: "pill pill--done" }, `${writingResult.score} / ${writingResult.total} checks`)
        )
      : null,
    el(
      "div",
      { className: "stack-sm" },
      nextLesson
        ? el(
            "button",
            {
              type: "button",
              className: "btn btn--primary btn--block",
              onClick: () => onNextLesson(nextLesson.id)
            },
            `Next Lesson: ${nextLesson.title}`
          )
        : null,
      el(
        "button",
        {
          type: "button",
          className: nextLesson ? "btn btn--secondary btn--block" : "btn btn--primary btn--block",
          onClick: onHome
        },
        "Back to Home"
      )
    )
  );
}

/**
 * Render the 4-stage 10-minute lesson runner for a lesson ID into container.
 */
export function renderLessonView(container, ctx, lessonId) {
  const { content, updateState, navigate } = ctx;
  const lesson = findLesson(content, lessonId);

  if (!lesson) {
    clear(container);
    container.appendChild(
      el(
        "section",
        { className: "card card--hero stack", role: "alert" },
        el("h1", { className: "page-title" }, "Lesson not found"),
        el("p", { className: "muted" }, `Could not load lesson "${lessonId ?? ""}".`),
        el(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--block",
            onClick: () => navigate("home")
          },
          "Back to Home"
        )
      )
    );
    return;
  }

  const lessonPassagesMap = new Map(
    (lesson.passages ?? []).filter((p) => p?.id).map((p) => [p.id, p])
  );
  const nextLesson = findNextLesson(content, lesson.id);

  const enteredAt = Date.now();
  let startedAt = null;
  let stage = "theory";
  let session = null;
  let awaitingContinue = false;
  let autoFirstTryCorrect = 0;
  let autoFirstTryTotal = 0;
  let autoRetryCleared = 0;
  let durationSec = 0;
  let writingResult = null;
  let lessonSaved = false;
  const missedById = new Map();

  function recordMiss(item) {
    if (!item?.id || missedById.has(item.id)) return;
    missedById.set(item.id, {
      itemId: item.id,
      source: lesson.id,
      skillTag: item.skillTag ?? ""
    });
  }

  function finishLesson() {
    stage = "summary";
    session = null;
    if (lessonSaved) return;
    lessonSaved = true;

    const baseTime = startedAt ?? enteredAt;
    durationSec = Math.max(0, Math.round((Date.now() - baseTime) / 1000));

    let nextState = recordLessonResult(ctx.state, lesson.id, {
      completedAt: new Date().toISOString(),
      firstTryCorrect: autoFirstTryCorrect,
      firstTryTotal: autoFirstTryTotal,
      durationSec
    });

    const missedEntries = Array.from(missedById.values());
    if (missedEntries.length > 0) {
      nextState = addMistakes(nextState, missedEntries);
    }

    updateState(nextState);
  }

  function startStage(targetStage) {
    awaitingContinue = false;
    if (targetStage === "quickCheck") {
      const items = lesson.quickCheck ?? [];
      if (items.length === 0) return startStage("activeDrill");
      stage = "quickCheck";
      session = createDrillSession(items, { enableRetry: false });
      return;
    }
    if (targetStage === "activeDrill") {
      const items = lesson.activeDrill ?? [];
      if (items.length === 0) return startStage("microTransfer");
      stage = "activeDrill";
      session = createDrillSession(items, { enableRetry: true, maxRetryMisses: 2 });
      return;
    }
    if (targetStage === "microTransfer") {
      const items = lesson.microTransfer ?? [];
      if (items.length === 0) return finishLesson();
      stage = "microTransfer";
      session = createDrillSession(items, { enableRetry: false });
      return;
    }
    finishLesson();
  }

  function advanceAfterCurrentStage() {
    if (stage === "quickCheck") {
      startStage("activeDrill");
      return;
    }
    if (stage === "activeDrill") {
      startStage("microTransfer");
      return;
    }
    finishLesson();
  }

  function handleExit(triggerEl) {
    if (stage === "theory" || stage === "summary") {
      navigate("home");
      return;
    }
    openExitConfirmModal(container, triggerEl, () => navigate("home"));
  }

  function render(shouldFocus = false) {
    clear(container);
    const current = stage === "theory" || stage === "summary" ? null : getCurrentItem(session);

    const topBar = renderTopBar({
      lesson,
      stage,
      session,
      current,
      onOpenRule: (triggerEl) => openRuleDrawer(container, lesson.theory, triggerEl),
      onExit: handleExit
    });

    if (stage === "theory") {
      const theoryCard = el(
        "section",
        { className: "card card--hero stack", "aria-label": "Stage 1: Lesson Theory" },
        el("span", { className: "pill pill--recommended" }, "Stage 1 · Rule (~2 min)"),
        renderTheoryBody(lesson.theory),
        el(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--block",
            onClick: () => {
              startedAt = Date.now();
              startStage("quickCheck");
              render(true);
            }
          },
          "Start Quick Check"
        )
      );
      container.appendChild(el("div", { className: "stack-lg" }, topBar, theoryCard));
      return;
    }

    if (stage === "summary") {
      const summaryCard = renderSummaryScreen({
        lesson,
        nextLesson,
        firstTryCorrect: autoFirstTryCorrect,
        firstTryTotal: autoFirstTryTotal,
        retryCleared: autoRetryCleared,
        durationSec,
        missedCount: missedById.size,
        writingResult,
        onNextLesson: (nextId) => navigate("lesson", { lessonId: nextId }),
        onHome: () => navigate("home")
      });
      container.appendChild(el("div", { className: "stack-lg" }, topBar, summaryCard));
      return;
    }

    if (!current) {
      advanceAfterCurrentStage();
      render(shouldFocus);
      return;
    }

    const exerciseHost = el("div");
    const feedbackHost = el("div");
    container.appendChild(el("div", { className: "stack-lg" }, topBar, exerciseHost, feedbackHost));

    const item = current.item;
    const isWriting = item.type === "writing-rubric";
    const isLastMicroTransfer =
      stage === "microTransfer" && session.queue.length === 1 && session.retryQueue.length === 0;
    const passage = resolvePassage(content, lessonPassagesMap, item);

    const rendered = renderExercise(exerciseHost, item, {
      passage,
      submitLabel: isWriting
        ? isLastMicroTransfer
          ? "Complete Lesson"
          : "Save & Continue"
        : "Check Answer",
      onSubmit: (answer) => {
        if (awaitingContinue) return;

        const step = submitDrillAnswer(session, answer);
        session = step.session;

        if (isWriting) {
          writingResult = {
            score: step.result.score ?? 0,
            total: step.result.total ?? (item.checklist?.length ?? 0)
          };
          if (isSessionComplete(session)) {
            advanceAfterCurrentStage();
          }
          render(true);
          return;
        }

        awaitingContinue = true;
        rendered.setDisabled(true);

        if (step.firstAttemptHit) {
          autoFirstTryCorrect += 1;
          autoFirstTryTotal += 1;
        } else if (step.firstAttemptMiss) {
          autoFirstTryTotal += 1;
          recordMiss(item);
        } else if (current.isRetryRound && step.result.correct) {
          autoRetryCleared += 1;
        }

        clear(feedbackHost);
        const { bannerEl, continueBtn } = renderFeedbackBanner({
          step,
          item,
          enableRetry: session.enableRetry,
          isRetryRound: current.isRetryRound,
          onContinue: () => {
            awaitingContinue = false;
            if (step.mustAcknowledgeReveal) {
              session = acknowledgeRevealedItem(session);
            }
            if (isSessionComplete(session)) {
              advanceAfterCurrentStage();
            }
            render(true);
          }
        });
        feedbackHost.appendChild(bannerEl);
        continueBtn.focus();
      }
    });

    if (shouldFocus) {
      rendered.focusPrimary();
    }
  }

  render(false);
}
