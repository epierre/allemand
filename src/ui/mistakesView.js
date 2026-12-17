import {
  acknowledgeRevealedItem,
  buildPracticeQueue,
  createDrillSession,
  getCurrentItem,
  isSessionComplete,
  submitDrillAnswer
} from "../core/session.js";
import { getUnresolvedMistakes, resolveMistake } from "../core/storage.js";
import { clear, el } from "./dom.js";
import { renderExercise } from "./exerciseRenderer.js";

const PRACTICE_BATCH_SIZE = 8;

function getSkillLabel(curriculum, skillTag) {
  if (!skillTag) return "";
  return curriculum?.skillTags?.[skillTag]?.label ?? skillTag;
}

function getSourceLabel(content, item) {
  if (!item) return "";
  if (item.source === "diagnostic" || !item.lessonId) {
    return "Day-0 Diagnostic";
  }
  const lessonTitle = content?.lessonsById?.[item.lessonId]?.title;
  return lessonTitle ? `Lesson · ${lessonTitle}` : item.lessonId;
}

function renderMistakeFeedbackBanner({ step, item, isRetryRound, onContinue }) {
  const { result, mustAcknowledgeReveal, firstAttemptHit } = step;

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
      el(
        "p",
        { className: "feedback-banner__body" },
        el("strong", null, "Exact answer: "),
        result.expectedDisplay || "—"
      ),
      item?.cue
        ? el("p", { className: "feedback-banner__body" }, el("strong", null, "Rule cue: "), item.cue)
        : null,
      result.explanation ? el("p", { className: "feedback-banner__body" }, result.explanation) : null
    );
  } else if (result.correct) {
    bannerClass += " feedback-banner--success";
    titleText = firstAttemptHit
      ? "Correct — marked resolved!"
      : "Cleared on retry (stays in bank for another first-try pass)";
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
    titleText = isRetryRound
      ? "Not quite — one more try coming up"
      : "Not quite — queued for Retry Round";
    const hasHint = typeof item?.hintEn === "string" && item.hintEn.trim().length > 0;
    const recallNudge = isRetryRound
      ? hasHint
        ? 'Check "Show English hint" if needed — one more try before the answer is revealed.'
        : "Take another look — one more try in the Retry Round before the answer is revealed."
      : hasHint
        ? 'You will retry this at the end of the round. Check "Show English hint" if needed.'
        : "You will see this item again in the Retry Round at the end of this session.";
    detailNode = el(
      "div",
      { className: "stack-sm" },
      item?.cue
        ? el("p", { className: "feedback-banner__body" }, el("strong", null, "Rule cue: "), item.cue)
        : null,
      el("p", { className: "feedback-banner__body" }, recallNudge)
    );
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

function renderEmptyState(container, onBackHome) {
  const header = el(
    "div",
    { className: "runner-topbar" },
    el(
      "div",
      { className: "row-between" },
      el("h1", { className: "page-title" }, "Practice Mistakes"),
      el(
        "button",
        { type: "button", className: "btn btn--ghost btn--sm", onClick: onBackHome },
        "Back to Home"
      )
    )
  );

  const card = el(
    "section",
    { className: "card card--hero stack", "aria-label": "Mistake Bank empty state" },
    el("span", { className: "pill pill--done" }, "Mistake Bank Clear"),
    el("h2", { className: "section-title" }, "All caught up — zero mistakes due!"),
    el(
      "p",
      { className: "muted" },
      "Every item you missed in the Day-0 Diagnostic or Module 1 lessons has been resolved. Continue your next lesson or review any topic from Home."
    ),
    el(
      "button",
      {
        type: "button",
        className: "btn btn--primary btn--block",
        onClick: onBackHome
      },
      "Back to Home"
    )
  );

  container.appendChild(el("div", { className: "stack-lg" }, header, card));
}

function renderSummaryScreen(
  container,
  { practicedTotal, resolvedCount, retryCleared, remainingDue, nextBatchCount, onNextBatch, onBackHome }
) {
  const header = el(
    "div",
    { className: "runner-topbar" },
    el(
      "div",
      { className: "row-between" },
      el("h1", { className: "page-title" }, "Practice Mistakes"),
      el(
        "button",
        { type: "button", className: "btn btn--ghost btn--sm", onClick: onBackHome },
        "Back to Home"
      )
    )
  );

  const allClear = remainingDue === 0;
  const card = el(
    "section",
    { className: "card card--hero stack", "aria-label": "Mistake practice summary" },
    el(
      "div",
      { className: "stack-sm" },
      el("span", { className: "pill pill--done" }, allClear ? "Mistake Bank Clear" : "Round Complete"),
      el(
        "h2",
        { className: "section-title" },
        allClear ? "Great work — every mistake is cleared!" : "Practice round complete"
      ),
      el(
        "p",
        { className: "muted" },
        allClear
          ? "You answered every remaining Mistake Bank item cleanly on the first try."
          : "Items answered right on the first try are resolved. Any item you missed stays in the Mistake Bank until you get it on a fresh first try."
      )
    ),
    el(
      "div",
      { className: "grid-2" },
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Practiced"),
        el("strong", { className: "page-title" }, String(practicedTotal)),
        el("span", { className: "muted" }, practicedTotal === 1 ? "item" : "items")
      ),
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Resolved (First-Try)"),
        el("strong", { className: "page-title" }, String(resolvedCount)),
        el("span", { className: "muted" }, resolvedCount === 1 ? "item cleared" : "items cleared")
      ),
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Cleared in Retry"),
        el("strong", { className: "page-title" }, String(retryCleared)),
        el("span", { className: "muted" }, "retry passes")
      ),
      el(
        "div",
        { className: "card card--muted stack-sm" },
        el("span", { className: "muted" }, "Still Due"),
        el("strong", { className: "page-title" }, String(remainingDue)),
        el("span", { className: "muted" }, remainingDue === 1 ? "item remaining" : "items remaining")
      )
    ),
    el(
      "div",
      { className: "stack-sm" },
      nextBatchCount > 0
        ? el(
            "button",
            {
              type: "button",
              className: "btn btn--primary btn--block",
              onClick: onNextBatch
            },
            `Practice Next Round (${nextBatchCount} ${nextBatchCount === 1 ? "item" : "items"})`
          )
        : null,
      el(
        "button",
        {
          type: "button",
          className: nextBatchCount > 0 ? "btn btn--secondary btn--block" : "btn btn--primary btn--block",
          onClick: onBackHome
        },
        "Back to Home"
      )
    )
  );

  container.appendChild(el("div", { className: "stack-lg" }, header, card));
}

/**
 * Render the Practice Mistakes drill view (up to 8 unresolved Mistake Bank items)
 * into container using the shared ctx contract.
 */
export function renderMistakesView(container, ctx) {
  const { content, updateState, navigate } = ctx;
  let currentState = ctx.state;
  let session = null;
  let resolvedCount = 0;
  let awaitingContinue = false;

  function loadRound() {
    const queue = buildPracticeQueue(currentState, content?.itemIndex, PRACTICE_BATCH_SIZE);
    resolvedCount = 0;
    awaitingContinue = false;
    session =
      queue.length > 0
        ? createDrillSession(queue, { enableRetry: true, maxRetryMisses: 2 })
        : null;
  }

  function render(shouldFocus = false) {
    clear(container);

    if (!session) {
      renderEmptyState(container, () => navigate("home"));
      return;
    }

    if (isSessionComplete(session)) {
      const nextBatch = buildPracticeQueue(currentState, content?.itemIndex, PRACTICE_BATCH_SIZE);
      const remainingDue = getUnresolvedMistakes(currentState).length;
      renderSummaryScreen(container, {
        practicedTotal: session.firstTryTotal,
        resolvedCount,
        retryCleared: session.stats.retryCleared,
        remainingDue,
        nextBatchCount: nextBatch.length,
        onNextBatch: () => {
          loadRound();
          render(true);
        },
        onBackHome: () => navigate("home")
      });
      return;
    }

    const current = getCurrentItem(session);
    const total = Math.max(1, session.firstTryTotal);
    const doneMain = session.firstTrySeen.size;
    const stepNum = current.isRetryRound ? total : Math.min(total, doneMain + 1);
    const pct = current.isRetryRound
      ? Math.round(((total - Math.min(total, current.remainingInRound)) / total) * 100)
      : Math.round((stepNum / total) * 100);

    const resolvedPill = el(
      "span",
      { className: "pill pill--done" },
      `${resolvedCount} resolved`
    );

    const statusLeft = current.isRetryRound
      ? el(
          "span",
          { className: "pill pill--focus" },
          `Retry Round · ${current.remainingInRound} left`
        )
      : el("span", { className: "muted" }, `Item ${stepNum} of ${total}`);

    const topBar = el(
      "div",
      { className: "runner-topbar" },
      el(
        "div",
        { className: "row-between" },
        el("h1", { className: "page-title" }, "Practice Mistakes"),
        el(
          "button",
          {
            type: "button",
            className: "btn btn--ghost btn--sm",
            onClick: () => navigate("home")
          },
          "Back to Home"
        )
      ),
      el("div", { className: "row-between" }, statusLeft, resolvedPill),
      el(
        "div",
        {
          className: "progress-track",
          role: "progressbar",
          "aria-label": "Mistake practice progress",
          "aria-valuemin": "0",
          "aria-valuemax": String(total),
          "aria-valuenow": String(
            current.isRetryRound ? total - Math.min(total, current.remainingInRound) : stepNum
          )
        },
        el("div", {
          className: current.isRetryRound ? "progress-fill progress-fill--focus" : "progress-fill",
          style: { width: `${Math.max(8, pct)}%` }
        })
      )
    );

    const item = current.item;
    const skillLabel = getSkillLabel(content?.curriculum, item.skillTag);
    const sourceLabel = getSourceLabel(content, item);
    const metaRow =
      skillLabel || sourceLabel
        ? el(
            "div",
            { className: "row" },
            skillLabel ? el("span", { className: "pill" }, skillLabel) : null,
            sourceLabel ? el("span", { className: "pill pill--upcoming" }, sourceLabel) : null
          )
        : null;

    const exerciseHost = el("div");
    const feedbackHost = el("div");
    container.appendChild(
      el("div", { className: "stack-lg" }, topBar, metaRow, exerciseHost, feedbackHost)
    );

    const passage = item?.passageId
      ? content?.passageIndex?.[item.passageId] ?? null
      : null;

    const rendered = renderExercise(exerciseHost, item, {
      passage,
      submitLabel: "Check Answer",
      onSubmit: (answer) => {
        if (awaitingContinue) return;
        awaitingContinue = true;
        rendered.setDisabled(true);

        const step = submitDrillAnswer(session, answer);
        session = step.session;

        if (step.firstAttemptHit) {
          currentState = resolveMistake(currentState, item.id);
          updateState(currentState);
          resolvedCount += 1;
          resolvedPill.textContent = `${resolvedCount} resolved`;
        }

        if (item.type === "writing-rubric") {
          awaitingContinue = false;
          render(true);
          return;
        }

        clear(feedbackHost);
        const { bannerEl, continueBtn } = renderMistakeFeedbackBanner({
          step,
          item,
          isRetryRound: current.isRetryRound,
          onContinue: () => {
            awaitingContinue = false;
            if (step.mustAcknowledgeReveal) {
              session = acknowledgeRevealedItem(session);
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

  loadRound();
  render(Boolean(session));
}
