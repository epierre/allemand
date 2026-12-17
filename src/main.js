import { loadState, saveState } from "./core/storage.js";
import { loadAppContent } from "./data/loader.js";
import { renderDiagnosticView } from "./ui/diagnosticView.js";
import { clear, el } from "./ui/dom.js";
import { renderHomeView } from "./ui/homeView.js";
import { renderLessonView } from "./ui/lessonView.js";
import { renderMistakesView } from "./ui/mistakesView.js";

function getSafeStorage(explicitStorage) {
  if (explicitStorage !== undefined) {
    return explicitStorage;
  }
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function scrollToTop() {
  try {
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo(0, 0);
    }
  } catch {
    // Ignore environments without scrollTo support.
  }
}

function renderLoadError(container, error, { isFileProtocol, onRetry }) {
  clear(container);

  const hintText = isFileProtocol
    ? "This app was opened directly from disk (file://). Modern browsers block loading content/*.json modules over file://."
    : "Could not fetch the curriculum data files (content/*.json). Make sure you are serving the project folder over HTTP.";

  const mainNode = el(
    "main",
    { className: "stack-lg" },
    el(
      "section",
      { className: "card card--hero stack", role: "alert" },
      el("span", { className: "pill pill--focus" }, "Unable to Start App"),
      el("h1", { className: "page-title" }, "Could not load study content"),
      el("p", { className: "muted" }, hintText),
      el(
        "div",
        { className: "exam-trap stack-sm" },
        el("strong", null, "How to run locally over HTTP"),
        el(
          "p",
          { style: { marginBottom: "0" } },
          "Open a terminal in the project folder and start Python's static server:"
        ),
        el(
          "pre",
          {
            className: "code-input",
            style: { minHeight: "auto", margin: "0", whiteSpace: "pre-wrap" }
          },
          "python3 -m http.server 8000"
        ),
        el(
          "p",
          { style: { marginBottom: "0" } },
          "Then open http://localhost:8000/ in your browser."
        )
      ),
      error?.message
        ? el("div", { className: "inline-error" }, `Details: ${error.message}`)
        : null,
      el(
        "button",
        {
          type: "button",
          className: "btn btn--primary btn--block",
          onClick: onRetry
        },
        "Retry Loading"
      )
    )
  );

  container.appendChild(mainNode);
}

/**
 * Load curriculum/diagnostic/module content, restore local state,
 * and mount the single-page view router into container.
 */
export async function mountApp({
  container,
  fetchImpl = typeof fetch === "function" ? fetch : undefined,
  baseUrl = ".",
  storage
} = {}) {
  if (!container) {
    throw new Error("App mount container (#app) was not found.");
  }

  clear(container);
  container.appendChild(el("p", { className: "loading-state" }, "Loading study workspace..."));

  let content;
  try {
    content = await loadAppContent(fetchImpl, baseUrl);
  } catch (error) {
    const isFileProtocol =
      typeof window !== "undefined" && window.location?.protocol === "file:";
    renderLoadError(container, error, {
      isFileProtocol,
      onRetry: () => mountApp({ container, fetchImpl, baseUrl, storage })
    });
    return null;
  }

  const resolvedStorage = getSafeStorage(storage);
  const viewHost = el("main", {
    className: "stack-lg",
    style: { display: "flex", flexDirection: "column", flex: "1" }
  });
  clear(container);
  container.appendChild(viewHost);

  const ctx = {
    state: loadState(resolvedStorage),
    content,
    updateState(nextState) {
      ctx.state = nextState;
      try {
        saveState(resolvedStorage, nextState);
      } catch {
        // Keep updated in-memory state if storage quota/permissions fail.
      }
    },
    navigate(route = "home", params = {}) {
      scrollToTop();
      switch (route) {
        case "diagnostic":
          renderDiagnosticView(viewHost, ctx, { initialView: params?.initialView });
          break;
        case "lesson":
          renderLessonView(viewHost, ctx, params?.lessonId);
          break;
        case "mistakes":
          renderMistakesView(viewHost, ctx);
          break;
        case "home":
        default:
          renderHomeView(viewHost, ctx);
          break;
      }
    }
  };

  ctx.navigate("home");
  return ctx;
}

if (typeof document !== "undefined") {
  const autoMount = () => {
    const appContainer = document.getElementById("app");
    if (appContainer) {
      mountApp({ container: appContainer });
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", autoMount, { once: true });
  } else {
    autoMount();
  }
}
