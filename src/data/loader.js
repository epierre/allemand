const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function resolveContentPath(baseUrl, relativePath) {
  const rel = String(relativePath ?? "").replace(/^\.\//, "");
  if (!baseUrl) {
    return rel;
  }
  if (/^https?:\/\//i.test(rel) || rel.startsWith("/")) {
    return rel;
  }
  const base = String(baseUrl).replace(/\/+$/, "");
  return base === "" ? `/${rel}` : `${base}/${rel}`;
}

function setSafeIndex(target, key, value) {
  if (typeof key !== "string" || key.length === 0 || UNSAFE_KEYS.has(key)) {
    return;
  }
  target[key] = value;
}

async function fetchJson(fetchImpl, url) {
  if (typeof fetchImpl !== "function") {
    throw new Error("A fetch implementation function is required to load content.");
  }
  const response =
    typeof globalThis.fetch === "function" && fetchImpl === globalThis.fetch
      ? await globalThis.fetch(url)
      : await fetchImpl(url);

  if (!response || !response.ok) {
    const status = response?.status ?? "unknown";
    const statusText = response?.statusText ? ` ${response.statusText}` : "";
    throw new Error(`Failed to load ${url}: HTTP ${status}${statusText}`);
  }
  return response.json();
}

function indexPassage(passageIndex, passage, source, lessonId) {
  if (!passage || typeof passage.id !== "string") return;
  setSafeIndex(passageIndex, passage.id, {
    ...passage,
    source,
    lessonId
  });
}

function indexItem(itemIndex, item, source, lessonId) {
  if (!item || typeof item.id !== "string") return;
  setSafeIndex(itemIndex, item.id, {
    ...item,
    source: item.source ?? source,
    lessonId: item.lessonId ?? lessonId,
    passageId: item.passageId ?? null
  });
}

/**
 * Dynamically load curriculum, Day-0 diagnostic, and all active modules,
 * returning indexed lessons, exercise items, and reading passages.
 */
export async function loadAppContent(fetchImpl = globalThis.fetch, baseUrl = ".") {
  const curriculum = await fetchJson(
    fetchImpl,
    resolveContentPath(baseUrl, "content/curriculum.json")
  );

  const activeModuleMeta = (curriculum?.modules ?? []).filter(
    (mod) => mod?.status === "active"
  );

  for (const mod of activeModuleMeta) {
    if (typeof mod.dataPath !== "string" || mod.dataPath.trim().length === 0) {
      throw new Error(`Active module "${mod.id ?? "unknown"}" is missing dataPath.`);
    }
  }

  const [diagnostic, ...modules] = await Promise.all([
    fetchJson(fetchImpl, resolveContentPath(baseUrl, "content/diagnostic.json")),
    ...activeModuleMeta.map((mod) =>
      fetchJson(fetchImpl, resolveContentPath(baseUrl, mod.dataPath))
    )
  ]);

  const lessonsById = {};
  const itemIndex = {};
  const passageIndex = {};

  for (const passage of diagnostic?.passages ?? []) {
    indexPassage(passageIndex, passage, "diagnostic", null);
  }
  for (const item of diagnostic?.items ?? []) {
    indexItem(itemIndex, item, "diagnostic", null);
  }
  if (diagnostic?.writingTask) {
    indexItem(itemIndex, diagnostic.writingTask, "diagnostic", null);
  }

  for (const mod of modules) {
    const moduleId = mod?.id ?? "";
    for (const lesson of mod?.lessons ?? []) {
      if (!lesson || typeof lesson.id !== "string") continue;
      setSafeIndex(lessonsById, lesson.id, {
        ...lesson,
        moduleId
      });

      for (const passage of lesson.passages ?? []) {
        indexPassage(passageIndex, passage, moduleId, lesson.id);
      }

      const lessonItems = [
        ...(lesson.quickCheck ?? []),
        ...(lesson.activeDrill ?? []),
        ...(lesson.microTransfer ?? [])
      ];
      for (const item of lessonItems) {
        indexItem(itemIndex, item, moduleId, lesson.id);
      }
    }
  }

  return {
    curriculum,
    diagnostic,
    modules,
    lessonsById,
    itemIndex,
    passageIndex
  };
}
