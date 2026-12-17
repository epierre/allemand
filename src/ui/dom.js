const BOOLEAN_PROPS = new Set([
  "disabled",
  "checked",
  "readOnly",
  "required",
  "hidden",
  "open",
  "selected",
  "multiple",
  "autofocus"
]);

function isPlainAttrs(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  if (typeof Node !== "undefined" && value instanceof Node) {
    return false;
  }
  return Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null;
}

function appendChildren(parent, children) {
  for (const child of children) {
    if (child === null || child === undefined || typeof child === "boolean") {
      continue;
    }
    if (Array.isArray(child)) {
      appendChildren(parent, child);
      continue;
    }
    if (typeof child === "object" && "nodeType" in child) {
      parent.appendChild(child);
      continue;
    }
    parent.appendChild(document.createTextNode(String(child)));
  }
}

function applyAttribute(node, key, value) {
  if (key === "innerHTML" || key === "outerHTML") {
    throw new Error(`Unsafe attribute "${key}" is disallowed in dom.el().`);
  }
  if (key === "className" || key === "class") {
    if (value !== null && value !== undefined && value !== false) {
      node.className = String(value);
    }
    return;
  }
  if (key === "style") {
    if (typeof value === "string") {
      node.setAttribute("style", value);
    } else if (value && typeof value === "object") {
      Object.assign(node.style, value);
    }
    return;
  }
  if (key === "dataset" && value && typeof value === "object") {
    for (const [dataKey, dataVal] of Object.entries(value)) {
      if (dataVal !== null && dataVal !== undefined) {
        node.dataset[dataKey] = String(dataVal);
      }
    }
    return;
  }
  if (key === "htmlFor" || key === "for") {
    if (value !== null && value !== undefined && value !== false) {
      node.setAttribute("for", String(value));
    }
    return;
  }
  if (key === "textContent") {
    node.textContent = value === null || value === undefined ? "" : String(value);
    return;
  }
  if (key === "value") {
    node.value = value === null || value === undefined ? "" : String(value);
    return;
  }
  if (key === "tabIndex") {
    if (value !== null && value !== undefined) {
      node.tabIndex = Number(value);
    }
    return;
  }
  if (key.startsWith("on") && typeof value === "function") {
    node.addEventListener(key.slice(2).toLowerCase(), value);
    return;
  }
  if (BOOLEAN_PROPS.has(key)) {
    node[key] = Boolean(value);
    return;
  }
  if (key.startsWith("aria-")) {
    if (value !== null && value !== undefined) {
      node.setAttribute(key, String(value));
    }
    return;
  }
  if (value === true) {
    node.setAttribute(key, "");
  } else if (value !== false && value !== null && value !== undefined) {
    node.setAttribute(key, String(value));
  }
}

/**
 * Safely create a DOM element using textContent/text nodes only (no raw HTML injection).
 */
export function el(tag, attrs = null, ...children) {
  const node = document.createElement(tag);
  let childList = children;

  if (isPlainAttrs(attrs)) {
    for (const [key, value] of Object.entries(attrs)) {
      applyAttribute(node, key, value);
    }
  } else if (attrs !== null && attrs !== undefined) {
    childList = [attrs, ...children];
  }

  appendChildren(node, childList);
  return node;
}

/**
 * Remove all children from a DOM node safely.
 */
export function clear(node) {
  if (!node) return;
  if (typeof node.replaceChildren === "function") {
    node.replaceChildren();
    return;
  }
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

/**
 * Insert text at the current selection/cursor position of an input or textarea,
 * restore focus and caret position, and emit an input event.
 */
export function insertAtCursor(inputEl, text) {
  if (!inputEl || inputEl.disabled || inputEl.readOnly) return;
  const insertion = String(text ?? "");
  const value = String(inputEl.value ?? "");
  const hasSelection =
    typeof inputEl.selectionStart === "number" &&
    typeof inputEl.selectionEnd === "number";
  const start = hasSelection ? inputEl.selectionStart : value.length;
  const end = hasSelection ? inputEl.selectionEnd : value.length;

  inputEl.value = value.slice(0, start) + insertion + value.slice(end);
  const nextCaret = start + insertion.length;

  if (typeof inputEl.focus === "function") {
    inputEl.focus();
  }
  if (typeof inputEl.setSelectionRange === "function") {
    inputEl.setSelectionRange(nextCaret, nextCaret);
  }
  if (typeof inputEl.dispatchEvent === "function" && typeof Event === "function") {
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

/**
 * Copy text to the clipboard using Clipboard API with a textarea fallback.
 */
export async function copyToClipboard(text) {
  const value = String(text ?? "");
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  if (typeof document === "undefined" || !document.body) {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  if (typeof textarea.setSelectionRange === "function") {
    textarea.setSelectionRange(0, value.length);
  }

  let copied = false;
  try {
    copied = typeof document.execCommand === "function" && document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}
