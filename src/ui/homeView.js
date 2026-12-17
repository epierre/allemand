import { buildResultFromSavedDiagnostic } from "../core/diagnostic.js";
import {
  decodeSyncCode,
  encodeSyncCode,
  getUnresolvedMistakes,
  resetState
} from "../core/storage.js";
import { clear, copyToClipboard, el } from "./dom.js";

const HOME_BUCKET_SPECS = [
  { id: "a1-core", shortLabel: "A1 Core" },
  { id: "a2-bridge", shortLabel: "A2 Bridge" },
  { id: "swiss-reading", shortLabel: "Swiss Reading" }
];

const TIER_LABELS = {
  strong: "Strong",
  "brush-up": "Brush up",
  focus: "Focus here"
};

function getSafeLocalStorage() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== "undefined" && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function collectActiveLessons(content) {
  const activeModules = Array.isArray(content?.modules) ? content.modules : [];
  const lessons = [];
  for (const mod of activeModules) {
    for (const lesson of mod?.lessons ?? []) {
      if (!lesson?.id) continue;
      lessons.push({
        ...lesson,
        moduleId: mod.id ?? "",
        moduleTitle: mod.title ?? mod.id ?? ""
      });
    }
  }
  return lessons;
}

function pickNextLesson(activeLessons, lessonsState, diagResult) {
  const completed = lessonsState ?? {};
  const recommended = diagResult?.recommendations?.module1Lessons ?? [];

  for (const rec of recommended) {
    const match = activeLessons.find((lesson) => lesson.id === rec.lessonId);
    if (match && !completed[match.id]) {
      return { lesson: match, isRecommended: true };
    }
  }

  const nextSequential = activeLessons.find((lesson) => !completed[lesson.id]) ?? null;
  return nextSequential ? { lesson: nextSequential, isRecommended: false } : null;
}

function formatFirstTryPercent(lessonProgress) {
  if (!lessonProgress) return null;
  const total = Number(lessonProgress.firstTryTotal ?? 0);
  const correct = Number(lessonProgress.firstTryCorrect ?? 0);
  if (!Number.isFinite(total) || total <= 0) return 100;
  return Math.round((correct / total) * 100);
}

function renderHeader(completedCount, totalActive) {
  const pct = totalActive > 0 ? Math.round((completedCount / totalActive) * 100) : 0;

  return el(
    "header",
    { className: "stack" },
    el(
      "div",
      { className: "app-header" },
      el(
        "div",
        { className: "brand-lockup" },
        el("span", { className: "brand-mark", "aria-hidden": "true" }),
        el(
          "div",
          null,
          el("h1", { className: "page-title" }, "Zollikon A2 Study"),
          el("p", { className: "subtitle" }, "Zollikon · KDE / fide A2 Reading & Writing")
        )
      )
    ),
    el(
      "section",
      { className: "card stack-sm", "aria-label": "Overall active curriculum progress" },
      el(
        "div",
        { className: "row-between" },
        el("strong", null, "Active Curriculum Progress"),
        el("span", { className: "muted" }, `${completedCount} / ${totalActive} lessons (${pct}%)`)
      ),
      el(
        "div",
        {
          className: "progress-track",
          role: "progressbar",
          "aria-label": "Completed active lessons",
          "aria-valuemin": "0",
          "aria-valuemax": String(totalActive),
          "aria-valuenow": String(completedCount)
        },
        el("div", {
          className: "progress-fill",
          style: { width: `${pct}%` }
        })
      )
    )
  );
}

function renderBucketPills(diagResult) {
  const pills = HOME_BUCKET_SPECS.map(({ id, shortLabel }) => {
    const score = diagResult.bucketScores?.[id] ?? { correct: 0, total: 0 };
    const tier = diagResult.bucketTiers?.[id] ?? "focus";
    const tierLabel = TIER_LABELS[tier] ?? tier;
    return el(
      "span",
      {
        className: `pill pill--${tier}`,
        "aria-label": `${shortLabel}: ${score.correct} of ${score.total} (${tierLabel})`
      },
      `${shortLabel} ${score.correct}/${score.total}`
    );
  });

  const writing = diagResult.writingScore ?? { checked: 0, total: 4 };
  pills.push(
    el(
      "span",
      {
        className: "pill",
        "aria-label": `Writing self-check: ${writing.checked} of ${writing.total}`
      },
      `Writing ${writing.checked}/${writing.total}`
    )
  );

  return el("div", { className: "row" }, pills);
}

function renderHeroCard(state, activeLessons, diagResult, unresolvedCount, navigate) {
  if (!diagResult) {
    const firstLesson = activeLessons[0] ?? null;
    return el(
      "section",
      { className: "card card--hero stack", "aria-label": "Next recommended step" },
      el(
        "div",
        { className: "stack-sm" },
        el("span", { className: "pill pill--recommended" }, "Day 0 · Start Here"),
        el("h2", { className: "section-title" }, "Map your starting gaps in ~12 minutes"),
        el(
          "p",
          { className: "muted" },
          "Take a low-pressure Day-0 Diagnostic (18 quick items + 1 short message) to tailor your Module 1 lesson priorities."
        )
      ),
      el(
        "div",
        { className: "stack-sm" },
        el(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--block",
            onClick: () => navigate("diagnostic", { initialView: "intro" })
          },
          "Start Day-0 Diagnostic (~12 min)"
        ),
        firstLesson
          ? el(
              "button",
              {
                type: "button",
                className: "btn btn--secondary btn--block",
                onClick: () => navigate("lesson", { lessonId: firstLesson.id })
              },
              "Skip to Module 1"
            )
          : null
      )
    );
  }

  const nextPick = pickNextLesson(activeLessons, state?.lessons, diagResult);
  const bucketPills = renderBucketPills(diagResult);

  if (!nextPick) {
    return el(
      "section",
      { className: "card card--hero stack", "aria-label": "Module 1 complete" },
      el(
        "div",
        { className: "stack-sm" },
        el("span", { className: "pill pill--done" }, "All Active Lessons Complete"),
        el("h2", { className: "section-title" }, "Great work — Module 1 is complete"),
        el(
          "p",
          { className: "muted" },
          "You finished every active 10-minute lesson. Review your diagnostic results, clear your Mistake Bank, or revisit any lesson below."
        )
      ),
      bucketPills,
      el(
        "div",
        { className: "row" },
        unresolvedCount > 0
          ? el(
              "button",
              {
                type: "button",
                className: "btn btn--primary",
                onClick: () => navigate("mistakes")
              },
              `Practice Mistakes (${unresolvedCount})`
            )
          : null,
        el(
          "button",
          {
            type: "button",
            className: "btn btn--secondary",
            onClick: () => navigate("diagnostic", { initialView: "results" })
          },
          "View Results / Retake"
        )
      )
    );
  }

  return el(
    "section",
    { className: "card card--hero stack", "aria-label": "Next recommended lesson" },
    el(
      "div",
      { className: "stack-sm" },
      el(
        "div",
        { className: "row" },
        el(
          "span",
          { className: nextPick.isRecommended ? "pill pill--recommended" : "pill" },
          nextPick.isRecommended ? "Recommended Next" : "Up Next"
        )
      ),
      el("h2", { className: "section-title" }, nextPick.lesson.title),
      el(
        "p",
        { className: "muted" },
        nextPick.isRecommended
          ? "Selected from your Day-0 Diagnostic priorities (~10 min)."
          : "Continue through your active curriculum (~10 min)."
      )
    ),
    bucketPills,
    el(
      "div",
      { className: "stack-sm" },
      el(
        "button",
        {
          type: "button",
          className: "btn btn--primary btn--block",
          onClick: () => navigate("lesson", { lessonId: nextPick.lesson.id })
        },
        `Continue: ${nextPick.lesson.title} (~10 min)`
      ),
      el(
        "button",
        {
          type: "button",
          className: "btn btn--secondary btn--block",
          onClick: () => navigate("diagnostic", { initialView: "results" })
        },
        "View Results / Retake"
      )
    )
  );
}

function renderMistakesCard(unresolvedCount, navigate) {
  if (unresolvedCount <= 0) return null;
  const itemText = unresolvedCount === 1 ? "1 item" : `${unresolvedCount} items`;
  const estMinutes = Math.max(2, Math.min(5, Math.ceil(Math.min(unresolvedCount, 8) * 0.6)));

  return el(
    "section",
    { className: "card stack-sm", "aria-label": "Practice mistakes" },
    el(
      "div",
      { className: "row-between" },
      el("h2", { className: "section-title" }, "Mistake Bank"),
      el("span", { className: "pill pill--focus" }, `${itemText} due`)
    ),
    el(
      "p",
      { className: "muted" },
      "Re-drill missed items from your diagnostic and lessons. First-try correct answers mark them resolved."
    ),
    el(
      "button",
      {
        type: "button",
        className: "btn btn--secondary btn--block",
        onClick: () => navigate("mistakes")
      },
      `Practice Mistakes (${itemText} · ~${estMinutes} min)`
    )
  );
}

function renderCurriculumRoadmap(state, content, diagResult, navigate) {
  const curriculumModules = Array.isArray(content?.curriculum?.modules)
    ? content.curriculum.modules
    : [];
  const loadedModulesById = new Map((content?.modules ?? []).map((mod) => [mod.id, mod]));
  const recommendedLessonIds = new Set(
    (diagResult?.recommendations?.module1Lessons ?? []).map((rec) => rec.lessonId)
  );
  const pass2FlaggedIds = new Set(
    (diagResult?.recommendations?.pass2Modules ?? []).map((mod) => mod.moduleId)
  );

  const diagnosticRow = el(
    "div",
    { className: "curriculum-item" },
    el(
      "div",
      { className: "stack-sm" },
      el(
        "div",
        { className: "row" },
        el("strong", null, content?.diagnostic?.title || "Day-0 Diagnostic (A1 → A2)"),
        state?.diagnostic
          ? el("span", { className: "pill pill--done" }, "Completed")
          : el("span", { className: "pill pill--upcoming" }, "Not started")
      ),
      el("span", { className: "muted" }, "18 quick checks + 1 short writing task (~12 min)")
    ),
    el(
      "button",
      {
        type: "button",
        className: "btn btn--secondary btn--sm",
        onClick: () =>
          navigate("diagnostic", { initialView: state?.diagnostic ? "results" : "intro" })
      },
      state?.diagnostic ? "View Results" : "Start"
    )
  );

  const activeSections = [];
  const upcomingCards = [];

  for (const meta of curriculumModules) {
    if (!meta) continue;
    if (meta.status === "active") {
      const fullMod = loadedModulesById.get(meta.id) ?? meta;
      const lessons = fullMod.lessons ?? meta.lessons ?? [];
      activeSections.push(
        el(
          "section",
          { className: "card stack", "aria-label": meta.title || fullMod.title },
          el(
            "div",
            { className: "stack-sm" },
            el("h3", { className: "section-title" }, meta.title || fullMod.title),
            meta.description ? el("p", { className: "muted" }, meta.description) : null
          ),
          el(
            "div",
            { className: "curriculum-list" },
            lessons.map((lesson, idx) => {
              const progress = state?.lessons?.[lesson.id] ?? null;
              const pct = formatFirstTryPercent(progress);
              const isRecommended = recommendedLessonIds.has(lesson.id) && !progress;

              return el(
                "div",
                { className: "curriculum-item" },
                el(
                  "div",
                  { className: "stack-sm" },
                  el("strong", null, `Lesson ${idx + 1}: ${lesson.title}`),
                  el(
                    "div",
                    { className: "row" },
                    progress
                      ? el("span", { className: "pill pill--done" }, `Done · ${pct}% first-try`)
                      : el("span", { className: "pill" }, "Not started · ~10 min"),
                    isRecommended
                      ? el("span", { className: "pill pill--recommended" }, "Recommended")
                      : null
                  )
                ),
                el(
                  "button",
                  {
                    type: "button",
                    className: progress ? "btn btn--secondary btn--sm" : "btn btn--primary btn--sm",
                    onClick: () => navigate("lesson", { lessonId: lesson.id })
                  },
                  progress ? "Review" : "Start"
                )
              );
            })
          )
        )
      );
    } else {
      const isFlagged = pass2FlaggedIds.has(meta.id);
      upcomingCards.push(
        el(
          "article",
          { className: "card card--muted stack-sm" },
          el(
            "div",
            { className: "row-between" },
            el("strong", null, meta.title ?? meta.id),
            el(
              "span",
              { className: isFlagged ? "pill pill--recommended" : "pill pill--upcoming" },
              isFlagged ? "Pass 2 Priority" : "Upcoming"
            )
          ),
          meta.description ? el("p", { className: "muted" }, meta.description) : null,
          el(
            "p",
            { className: "muted" },
            "Coming in Pass 2 — tailored after your diagnostic"
          )
        )
      );
    }
  }

  return el(
    "section",
    { className: "stack", "aria-label": "Study curriculum roadmap" },
    el(
      "div",
      { className: "card stack" },
      el("h2", { className: "section-title" }, "Curriculum Roadmap"),
      el("div", { className: "curriculum-list" }, diagnosticRow)
    ),
    ...activeSections,
    upcomingCards.length > 0
      ? el(
          "section",
          { className: "stack", "aria-label": "Upcoming Pass 2 modules" },
          el("h3", { className: "section-title" }, "Pass 2 Roadmap (Modules 2–6)"),
          ...upcomingCards
        )
      : null
  );
}

function openModalDialog(hostContainer, { titleId, titleText, triggerEl, buildContent }) {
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

  const bodyNodes = buildContent({ closeModal });
  const dialog = el(
    "div",
    {
      className: "modal-dialog stack",
      role: "dialog",
      "aria-modal": "true",
      "aria-labelledby": titleId
    },
    el("h2", { id: titleId, className: "section-title" }, titleText),
    ...bodyNodes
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

  const firstFocusable = dialog.querySelector("button, textarea, input");
  firstFocusable?.focus?.();
}

function openSyncModal(hostContainer, state, triggerEl, onImported) {
  const exportCode = encodeSyncCode(state);

  openModalDialog(hostContainer, {
    titleId: "sync-modal-title",
    titleText: "Sync Progress (Export / Import)",
    triggerEl,
    buildContent({ closeModal }) {
      const exportArea = el("textarea", {
        id: "sync-export-code",
        className: "code-input",
        readOnly: true,
        value: exportCode,
        style: { wordBreak: "break-all" }
      });
      const copyStatusEl = el("span", {
        className: "toast-status",
        role: "status",
        "aria-live": "polite",
        hidden: true
      });
      const importArea = el("textarea", {
        id: "sync-import-code",
        className: "code-input",
        placeholder: "Paste a sync code from another device..."
      });
      const errorEl = el("div", {
        className: "inline-error",
        role: "alert",
        hidden: true
      });

      const copyBtn = el(
        "button",
        {
          type: "button",
          className: "btn btn--secondary btn--sm",
          onClick: async () => {
            const copied = await copyToClipboard(exportCode);
            copyStatusEl.hidden = false;
            copyStatusEl.textContent = copied
              ? "Copied sync code to clipboard."
              : "Clipboard unavailable — select and copy the code above.";
          }
        },
        "Copy Sync Code"
      );

      const importBtn = el(
        "button",
        {
          type: "button",
          className: "btn btn--primary",
          onClick: () => {
            const decoded = decodeSyncCode(importArea.value);
            if (!decoded.ok) {
              errorEl.hidden = false;
              errorEl.textContent = decoded.error || "Invalid sync code.";
              return;
            }
            errorEl.hidden = true;
            errorEl.textContent = "";
            closeModal();
            onImported(decoded.state);
          }
        },
        "Import Progress"
      );

      const closeBtn = el(
        "button",
        {
          type: "button",
          className: "btn btn--ghost",
          onClick: closeModal
        },
        "Close"
      );

      return [
        el(
          "p",
          { className: "muted" },
          "Move your diagnostic, lessons, and Mistake Bank between your phone and laptop."
        ),
        el(
          "div",
          { className: "stack-sm" },
          el("label", { htmlFor: "sync-export-code" }, el("strong", null, "Export from this device")),
          exportArea,
          el("div", { className: "row" }, copyBtn, copyStatusEl)
        ),
        el(
          "div",
          { className: "stack-sm" },
          el("label", { htmlFor: "sync-import-code" }, el("strong", null, "Import from another device")),
          importArea,
          errorEl
        ),
        el("div", { className: "row-between" }, closeBtn, importBtn)
      ];
    }
  });
}

function openResetModal(hostContainer, triggerEl, onConfirmReset) {
  openModalDialog(hostContainer, {
    titleId: "reset-modal-title",
    titleText: "Reset All Progress?",
    triggerEl,
    buildContent({ closeModal }) {
      return [
        el(
          "p",
          { className: "muted" },
          "This permanently deletes your saved Day-0 Diagnostic results, completed lessons, and Mistake Bank on this device."
        ),
        el(
          "div",
          { className: "row-between" },
          el(
            "button",
            {
              type: "button",
              className: "btn btn--secondary",
              onClick: closeModal
            },
            "Cancel"
          ),
          el(
            "button",
            {
              type: "button",
              className: "btn btn--danger",
              onClick: () => {
                closeModal();
                onConfirmReset();
              }
            },
            "Yes, Reset Progress"
          )
        )
      ];
    }
  });
}

/**
 * Render the Home Dashboard view into container using the shared ctx contract.
 */
export function renderHomeView(container, ctx) {
  const { content, updateState, navigate } = ctx;
  let currentState = ctx.state;
  let statusBanner = "";

  function render() {
    clear(container);

    const activeLessons = collectActiveLessons(content);
    const completedCount = activeLessons.filter((lesson) =>
      Boolean(currentState?.lessons?.[lesson.id])
    ).length;
    const diagResult = currentState?.diagnostic
      ? buildResultFromSavedDiagnostic(
          currentState.diagnostic,
          content?.diagnostic,
          content?.curriculum
        )
      : null;
    const unresolvedCount = getUnresolvedMistakes(currentState).length;

    const syncBtn = el(
      "button",
      {
        type: "button",
        className: "btn btn--ghost btn--sm",
        onClick: () => {
          openSyncModal(container, currentState, syncBtn, (importedState) => {
            currentState = importedState;
            statusBanner = "Progress imported successfully.";
            updateState(importedState);
            render();
          });
        }
      },
      "Sync Progress (Export / Import)"
    );

    const resetBtn = el(
      "button",
      {
        type: "button",
        className: "btn btn--ghost btn--sm",
        onClick: () => {
          openResetModal(container, resetBtn, () => {
            const freshState = resetState(getSafeLocalStorage());
            currentState = freshState;
            statusBanner = "All saved progress has been reset.";
            updateState(freshState);
            render();
          });
        }
      },
      "Reset Progress"
    );

    const root = el(
      "div",
      { className: "stack-lg" },
      renderHeader(completedCount, activeLessons.length),
      statusBanner
        ? el(
            "div",
            { className: "toast-status", role: "status", "aria-live": "polite" },
            statusBanner
          )
        : null,
      renderHeroCard(currentState, activeLessons, diagResult, unresolvedCount, navigate),
      renderMistakesCard(unresolvedCount, navigate),
      renderCurriculumRoadmap(currentState, content, diagResult, navigate),
      el("footer", { className: "app-footer" }, syncBtn, resetBtn)
    );

    container.appendChild(root);
  }

  render();
}
