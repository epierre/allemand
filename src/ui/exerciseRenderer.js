import { countWords, isWritingUnlocked } from "../core/grading.js";
import { clear, el, insertAtCursor } from "./dom.js";

const UMLAUT_CHARS = ["ä", "ö", "ü", "Ä", "Ö", "Ü"];

function renderPassageCard(passage) {
  if (!passage) return null;

  const format = passage.format || "notice";
  const formatLabel = format === "email" ? "E-Mail" : "Mitteilung · Notice";
  const paragraphs = String(passage.body ?? "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => el("p", { className: "passage-paragraph" }, block));

  return el(
    "section",
    {
      className: `passage-card passage-card--${format}`,
      "aria-label": passage.title || "Reading passage"
    },
    el(
      "div",
      { className: "passage-header" },
      el("span", { className: "passage-badge" }, formatLabel),
      el("h3", { className: "passage-title" }, passage.title ?? "")
    ),
    el("div", { className: "passage-body" }, paragraphs)
  );
}

function renderHintToggle(item) {
  const hasHintEn = typeof item.hintEn === "string" && item.hintEn.trim().length > 0;
  const hasScenarioHint =
    typeof item.scenarioHintEn === "string" && item.scenarioHintEn.trim().length > 0;
  const hasBulletHints =
    Array.isArray(item.bulletHintsEn) && item.bulletHintsEn.length > 0;

  if (!hasHintEn && !hasScenarioHint && !hasBulletHints) {
    return null;
  }

  return el(
    "details",
    { className: "hint-toggle" },
    el("summary", { className: "hint-toggle__summary" }, "Show English hint"),
    el(
      "div",
      { className: "hint-toggle__body" },
      hasHintEn ? el("p", { className: "hint-toggle__text" }, item.hintEn) : null,
      hasScenarioHint ? el("p", { className: "hint-toggle__text" }, item.scenarioHintEn) : null,
      hasBulletHints
        ? el(
            "ul",
            { className: "hint-toggle__list" },
            item.bulletHintsEn.map((hint) => el("li", null, hint))
          )
        : null
    )
  );
}

function renderUmlautBar(inputEl) {
  const buttons = UMLAUT_CHARS.map((ch) =>
    el(
      "button",
      {
        type: "button",
        className: "umlaut-btn",
        "aria-label": `Insert ${ch}`,
        onMousedown: (event) => {
          event.preventDefault();
        },
        onClick: () => {
          if (!inputEl.disabled) {
            insertAtCursor(inputEl, ch);
          }
        }
      },
      ch
    )
  );

  const barEl = el(
    "div",
    { className: "umlaut-bar", role: "group", "aria-label": "German umlaut helpers" },
    buttons
  );

  return { barEl, buttons };
}

function bindRadioArrowNav(buttons, isDisabledFn) {
  buttons.forEach((btn, idx) => {
    btn.addEventListener("keydown", (event) => {
      if (isDisabledFn() || buttons.length === 0) return;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        buttons[(idx + 1) % buttons.length]?.focus();
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
      }
    });
  });
}

function renderMultipleChoice(item, { submitLabel, onSubmit }) {
  const choices = item.choices ?? [];
  let selectedIndex = null;
  let isDisabled = false;
  const choiceButtons = [];

  const submitBtn = el(
    "button",
    { type: "button", className: "btn btn--primary btn--block", disabled: true },
    submitLabel
  );

  function sync() {
    choiceButtons.forEach((btn, idx) => {
      const selected = idx === selectedIndex;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
      btn.disabled = isDisabled;
    });
    submitBtn.disabled = isDisabled || selectedIndex === null;
  }

  const choiceList = el(
    "div",
    {
      className: "choice-list",
      role: "radiogroup",
      "aria-label": item.prompt || "Answer choices"
    },
    choices.map((choiceText, idx) => {
      const letter = String.fromCharCode(65 + idx);
      const btn = el(
        "button",
        {
          type: "button",
          className: "choice-btn",
          role: "radio",
          "aria-checked": "false",
          onClick: () => {
            if (isDisabled) return;
            selectedIndex = idx;
            sync();
          }
        },
        el("span", { className: "choice-indicator", "aria-hidden": "true" }, letter),
        el("span", { className: "choice-text" }, choiceText)
      );
      choiceButtons.push(btn);
      return btn;
    })
  );

  bindRadioArrowNav(choiceButtons, () => isDisabled);

  submitBtn.addEventListener("click", () => {
    if (isDisabled || selectedIndex === null) return;
    onSubmit?.(selectedIndex);
  });

  sync();

  return {
    bodyNodes: [choiceList, el("div", { className: "exercise-actions" }, submitBtn)],
    focusPrimary() {
      const target = choiceButtons[selectedIndex ?? 0] ?? submitBtn;
      target?.focus();
    },
    setDisabled(disabled) {
      isDisabled = Boolean(disabled);
      sync();
    }
  };
}

function renderTrueFalse(item, { submitLabel, onSubmit }) {
  let selectedValue = null;
  let isDisabled = false;

  const submitBtn = el(
    "button",
    { type: "button", className: "btn btn--primary btn--block", disabled: true },
    submitLabel
  );

  const options = [
    { value: true, main: "Richtig", sub: "True" },
    { value: false, main: "Falsch", sub: "False" }
  ];

  const buttons = options.map((opt) =>
    el(
      "button",
      {
        type: "button",
        className: "tf-btn",
        role: "radio",
        "aria-checked": "false",
        onClick: () => {
          if (isDisabled) return;
          selectedValue = opt.value;
          sync();
        }
      },
      el("span", { className: "tf-btn__main" }, opt.main),
      el("span", { className: "tf-btn__sub" }, opt.sub)
    )
  );

  bindRadioArrowNav(buttons, () => isDisabled);

  function sync() {
    buttons.forEach((btn, idx) => {
      const selected = selectedValue === options[idx].value;
      btn.classList.toggle("is-selected", selected);
      btn.setAttribute("aria-checked", String(selected));
      btn.disabled = isDisabled;
    });
    submitBtn.disabled = isDisabled || selectedValue === null;
  }

  const grid = el(
    "div",
    {
      className: "tf-grid",
      role: "radiogroup",
      "aria-label": item.prompt || "True or False"
    },
    buttons
  );

  submitBtn.addEventListener("click", () => {
    if (isDisabled || selectedValue === null) return;
    onSubmit?.(selectedValue);
  });

  sync();

  return {
    bodyNodes: [grid, el("div", { className: "exercise-actions" }, submitBtn)],
    focusPrimary() {
      const idx = selectedValue === false ? 1 : 0;
      (buttons[idx] ?? submitBtn)?.focus();
    },
    setDisabled(disabled) {
      isDisabled = Boolean(disabled);
      sync();
    }
  };
}

function renderWordOrder(item, { submitLabel, onSubmit }) {
  const tokens = item.tokens ?? [];
  const endPunctuation = item.endPunctuation ?? ".";
  let selectedIndices = [];
  let isDisabled = false;

  const trayEl = el("div", {
    className: "word-tray",
    role: "group",
    "aria-label": "Answer tray"
  });
  const bankEl = el("div", {
    className: "word-bank",
    role: "group",
    "aria-label": "Word bank"
  });
  const statusEl = el("p", { className: "word-status muted" });
  const clearBtn = el(
    "button",
    { type: "button", className: "btn btn--secondary", disabled: true },
    "Clear"
  );
  const submitBtn = el(
    "button",
    { type: "button", className: "btn btn--primary", disabled: true },
    submitLabel
  );

  function renderTiles() {
    clear(trayEl);
    if (selectedIndices.length === 0) {
      trayEl.appendChild(
        el("span", { className: "word-tray-placeholder" }, "Tap words below in order")
      );
    } else {
      selectedIndices.forEach((origIdx, pos) => {
        const tokenText = tokens[origIdx];
        trayEl.appendChild(
          el(
            "button",
            {
              type: "button",
              className: "word-chip word-chip--placed",
              disabled: isDisabled,
              "aria-label": `Remove ${tokenText} from position ${pos + 1}`,
              onClick: (event) => {
                if (isDisabled) return;
                selectedIndices = selectedIndices.filter((_, i) => i !== pos);
                renderTiles();
                if (event.detail === 0) {
                  const trayBtns = trayEl.querySelectorAll("button:not(:disabled)");
                  (trayBtns[pos] ?? trayBtns[pos - 1] ?? bankEl.querySelector("button:not(:disabled)"))?.focus();
                }
              }
            },
            tokenText
          )
        );
      });
    }

    trayEl.appendChild(
      el("span", { className: "word-punctuation", "aria-hidden": "true" }, endPunctuation)
    );

    const usedSet = new Set(selectedIndices);
    clear(bankEl);
    tokens.forEach((tokenText, origIdx) => {
      const used = usedSet.has(origIdx);
      bankEl.appendChild(
        el(
          "button",
          {
            type: "button",
            className: used ? "word-chip word-chip--used" : "word-chip",
            disabled: isDisabled || used,
            tabIndex: used ? -1 : 0,
            "aria-hidden": used ? "true" : "false",
            onClick: (event) => {
              if (isDisabled || used) return;
              selectedIndices = [...selectedIndices, origIdx];
              renderTiles();
              if (event.detail === 0) {
                focusPrimary();
              }
            }
          },
          tokenText
        )
      );
    });

    statusEl.textContent = `${selectedIndices.length} / ${tokens.length} words placed`;
    clearBtn.disabled = isDisabled || selectedIndices.length === 0;
    submitBtn.disabled = isDisabled || selectedIndices.length !== tokens.length;
  }

  clearBtn.addEventListener("click", () => {
    if (isDisabled) return;
    selectedIndices = [];
    renderTiles();
    focusPrimary();
  });

  submitBtn.addEventListener("click", () => {
    if (isDisabled || selectedIndices.length !== tokens.length) return;
    onSubmit?.([...selectedIndices]);
  });

  function focusPrimary() {
    const firstBankBtn = bankEl.querySelector("button:not(:disabled)");
    (firstBankBtn ?? submitBtn)?.focus();
  }

  renderTiles();

  return {
    bodyNodes: [
      trayEl,
      statusEl,
      bankEl,
      el("div", { className: "word-actions" }, clearBtn, submitBtn)
    ],
    focusPrimary,
    setDisabled(disabled) {
      isDisabled = Boolean(disabled);
      renderTiles();
    }
  };
}

function renderFillBlank(item, { submitLabel, onSubmit }) {
  const template = String(item.sentenceTemplate ?? "___");
  const parts = template.split("___");
  const before = parts[0] ?? "";
  const after = parts.slice(1).join("___");

  if (item.mode === "bank") {
    const bank = item.bank ?? [];
    let selectedChoice = null;
    let isDisabled = false;
    const bankButtons = [];

    const blankPill = el("span", { className: "sentence-blank" }, "___");
    const sentenceEl = el("p", { className: "sentence-template" }, before, blankPill, after);
    const submitBtn = el(
      "button",
      { type: "button", className: "btn btn--primary btn--block", disabled: true },
      submitLabel
    );

    function sync() {
      blankPill.textContent = selectedChoice ?? "___";
      blankPill.classList.toggle("is-filled", selectedChoice !== null);
      bankButtons.forEach((btn, idx) => {
        const selected = bank[idx] === selectedChoice;
        btn.classList.toggle("is-selected", selected);
        btn.setAttribute("aria-checked", String(selected));
        btn.disabled = isDisabled;
      });
      submitBtn.disabled = isDisabled || selectedChoice === null;
    }

    const bankGroup = el(
      "div",
      {
        className: "choice-chip-list",
        role: "radiogroup",
        "aria-label": "Word bank options"
      },
      bank.map((choice) => {
        const btn = el(
          "button",
          {
            type: "button",
            className: "word-chip choice-chip",
            role: "radio",
            "aria-checked": "false",
            onClick: () => {
              if (isDisabled) return;
              selectedChoice = choice;
              sync();
            }
          },
          choice
        );
        bankButtons.push(btn);
        return btn;
      })
    );

    bindRadioArrowNav(bankButtons, () => isDisabled);

    submitBtn.addEventListener("click", () => {
      if (isDisabled || selectedChoice === null) return;
      onSubmit?.(selectedChoice);
    });

    sync();

    return {
      bodyNodes: [sentenceEl, bankGroup, el("div", { className: "exercise-actions" }, submitBtn)],
      focusPrimary() {
        const selectedIdx = bank.findIndex((c) => c === selectedChoice);
        (bankButtons[selectedIdx >= 0 ? selectedIdx : 0] ?? submitBtn)?.focus();
      },
      setDisabled(disabled) {
        isDisabled = Boolean(disabled);
        sync();
      }
    };
  }

  let isDisabled = false;
  const inputEl = el("input", {
    type: "text",
    className: "blank-input",
    placeholder: "type answer",
    autocomplete: "off",
    autocapitalize: "none",
    autocorrect: "off",
    spellcheck: "false",
    "aria-label": "Type the missing German word"
  });
  const { barEl: umlautBar, buttons: umlautButtons } = renderUmlautBar(inputEl);
  const submitBtn = el(
    "button",
    { type: "submit", className: "btn btn--primary btn--block", disabled: true },
    submitLabel
  );

  function sync() {
    const hasValue = inputEl.value.trim().length > 0;
    inputEl.disabled = isDisabled;
    umlautButtons.forEach((btn) => {
      btn.disabled = isDisabled;
    });
    submitBtn.disabled = isDisabled || !hasValue;
  }

  inputEl.addEventListener("input", sync);

  const form = el(
    "form",
    {
      className: "stack",
      onSubmit: (event) => {
        event.preventDefault();
        if (isDisabled || inputEl.value.trim().length === 0) return;
        onSubmit?.(inputEl.value);
      }
    },
    el("p", { className: "sentence-template" }, before, inputEl, after),
    umlautBar,
    el("div", { className: "exercise-actions" }, submitBtn)
  );

  sync();

  return {
    bodyNodes: [form],
    focusPrimary() {
      if (!isDisabled) {
        inputEl.focus();
      }
    },
    setDisabled(disabled) {
      isDisabled = Boolean(disabled);
      sync();
    }
  };
}

function renderWritingRubric(item, { submitLabel, onSubmit, initialDraft, initialChecks }) {
  let draft = String(initialDraft ?? "");
  const checklist = item.checklist ?? [];
  const checks = {};
  for (const entry of checklist) {
    checks[entry.id] = Boolean(initialChecks?.[entry.id]);
  }
  const hasInitialChecks = checklist.some((entry) => checks[entry.id]);
  let draftedOnPaper = hasInitialChecks && !isWritingUnlocked(draft, false);
  let revealed = hasInitialChecks;
  let isDisabled = false;

  const minWords = item.targetWords?.min ?? 25;
  const maxWords = item.targetWords?.max ?? 40;

  const scenarioBox = el(
    "div",
    { className: "writing-scenario" },
    el("p", { className: "writing-scenario__text" }, item.scenario ?? ""),
    el(
      "ul",
      { className: "writing-bullets" },
      (item.bulletPoints ?? []).map((bullet) => el("li", null, bullet))
    )
  );

  const hintNode = renderHintToggle(item);

  const paperTipNode = item.paperTip
    ? el(
        "div",
        { className: "paper-tip" },
        "Exam tip: On the real KDE/fide exam, you write by hand. Try writing your draft on paper first before typing or revealing the model answer."
      )
    : null;

  const textarea = el("textarea", {
    className: "writing-textarea",
    rows: 5,
    value: draft,
    placeholder: "Schreiben Sie Ihre Nachricht auf Deutsch...",
    "aria-label": "Your German message draft"
  });
  const { barEl: umlautBar, buttons: umlautButtons } = renderUmlautBar(textarea);

  const wordCounterEl = el("span", { className: "word-counter" });
  const paperCheckbox = el("input", {
    type: "checkbox",
    checked: draftedOnPaper
  });
  const paperRow = el(
    "label",
    { className: "checkbox-row" },
    paperCheckbox,
    el("span", null, "I wrote my draft on paper")
  );

  const revealBtn = el(
    "button",
    { type: "button", className: "btn btn--secondary btn--block" },
    "Reveal Model Answer & Self-Check"
  );

  const checkboxEls = [];
  const checklistList = el(
    "div",
    { className: "checklist-list" },
    checklist.map((entry) => {
      const cb = el("input", {
        type: "checkbox",
        checked: Boolean(checks[entry.id])
      });
      cb.addEventListener("change", () => {
        checks[entry.id] = cb.checked;
      });
      checkboxEls.push(cb);
      return el("label", { className: "checklist-item" }, cb, el("span", null, entry.label));
    })
  );

  const submitBtn = el(
    "button",
    { type: "button", className: "btn btn--primary btn--block" },
    submitLabel || "Save & Continue"
  );

  const revealSection = el(
    "div",
    { className: "writing-reveal stack" },
    el(
      "div",
      { className: "model-answer-card" },
      el("div", { className: "model-answer-card__label" }, "Model Answer (Swiss Standard German)"),
      el("div", { className: "model-answer-text" }, item.modelAnswer ?? "")
    ),
    el("h3", { className: "checklist-heading" }, "Self-Check Rubric"),
    checklistList,
    el("div", { className: "exercise-actions" }, submitBtn)
  );

  function sync() {
    const words = countWords(draft);
    const unlocked = isWritingUnlocked(draft, draftedOnPaper);
    wordCounterEl.textContent = unlocked
      ? `${words} / ${minWords}–${maxWords} words`
      : `${words} / ${minWords}–${maxWords} words · write 10+ words or tick paper draft to unlock`;
    wordCounterEl.classList.toggle("is-in-range", words >= minWords && words <= maxWords);

    textarea.disabled = isDisabled;
    umlautButtons.forEach((btn) => {
      btn.disabled = isDisabled;
    });
    paperCheckbox.disabled = isDisabled;
    revealBtn.disabled = isDisabled || !unlocked || revealed;
    revealBtn.hidden = revealed;
    revealSection.hidden = !revealed;
    checkboxEls.forEach((cb) => {
      cb.disabled = isDisabled;
    });
    submitBtn.disabled = isDisabled || !revealed;
  }

  textarea.addEventListener("input", () => {
    draft = textarea.value;
    sync();
  });

  paperCheckbox.addEventListener("change", () => {
    draftedOnPaper = paperCheckbox.checked;
    sync();
  });

  revealBtn.addEventListener("click", () => {
    if (isDisabled || !isWritingUnlocked(draft, draftedOnPaper)) return;
    revealed = true;
    sync();
    checkboxEls[0]?.focus();
  });

  submitBtn.addEventListener("click", () => {
    if (isDisabled || !revealed) return;
    onSubmit?.({ draft, checks: { ...checks } });
  });

  sync();

  return {
    bodyNodes: [
      scenarioBox,
      hintNode,
      paperTipNode,
      el("div", { className: "stack-sm" }, textarea, umlautBar),
      el("div", { className: "writing-meta" }, wordCounterEl, paperRow),
      revealBtn,
      revealSection
    ],
    focusPrimary() {
      if (!isDisabled) {
        textarea.focus();
      }
    },
    setDisabled(disabled) {
      isDisabled = Boolean(disabled);
      sync();
    }
  };
}

/**
 * Render any of the 5 supported exercise item types into container.
 * Returns { focusPrimary(), setDisabled(disabled) } so callers can focus inputs
 * and freeze controls while showing feedback banners without overwriting selections.
 */
export function renderExercise(
  container,
  item,
  {
    passage = null,
    submitLabel = "Check Answer",
    onSubmit,
    initialDraft = "",
    initialChecks = {}
  } = {}
) {
  clear(container);

  const isWriting = item?.type === "writing-rubric";
  const passageNode = renderPassageCard(passage);
  const contextNode = item?.context
    ? el("p", { className: "exercise-context" }, item.context)
    : null;
  const promptNode =
    !isWriting && item?.prompt
      ? el("h2", { className: "exercise-prompt" }, item.prompt)
      : null;
  const cueNode = item?.cue ? el("p", { className: "exercise-cue" }, item.cue) : null;
  const hintNode = !isWriting ? renderHintToggle(item) : null;

  let rendered;
  switch (item?.type) {
    case "multiple-choice":
      rendered = renderMultipleChoice(item, { submitLabel, onSubmit });
      break;
    case "true-false":
      rendered = renderTrueFalse(item, { submitLabel, onSubmit });
      break;
    case "word-order":
      rendered = renderWordOrder(item, { submitLabel, onSubmit });
      break;
    case "fill-blank":
      rendered = renderFillBlank(item, { submitLabel, onSubmit });
      break;
    case "writing-rubric":
      rendered = renderWritingRubric(item, {
        submitLabel,
        onSubmit,
        initialDraft,
        initialChecks
      });
      break;
    default:
      throw new Error(`Unsupported exercise type: ${item?.type}`);
  }

  const card = el(
    "div",
    {
      className: "exercise-card stack",
      dataset: { itemType: item.type, itemId: item.id ?? "" }
    },
    passageNode,
    contextNode,
    promptNode,
    cueNode,
    hintNode,
    ...rendered.bodyNodes
  );

  container.appendChild(card);

  return {
    focusPrimary: rendered.focusPrimary,
    setDisabled: rendered.setDisabled
  };
}
