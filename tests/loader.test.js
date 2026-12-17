import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadAppContent } from "../src/data/loader.js";

function createMockFetch(routes) {
  const requestedUrls = [];
  const fetchImpl = async (url) => {
    requestedUrls.push(url);
    if (!Object.hasOwn(routes, url)) {
      return {
        ok: false,
        status: 404,
        statusText: "Not Found",
        async json() {
          throw new Error("Should not call json() on 404");
        }
      };
    }
    const entry = routes[url];
    if (entry.ok === false) {
      return {
        ok: false,
        status: entry.status ?? 500,
        statusText: entry.statusText ?? "Internal Server Error",
        async json() {
          throw new Error("Should not call json() on error response");
        }
      };
    }
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      async json() {
        return structuredClone(entry.data);
      }
    };
  };
  return { fetchImpl, requestedUrls };
}

function makeFixtureRoutes(prefix = ".") {
  const curriculum = {
    buckets: {
      "a1-core": { label: "A1 Core" },
      "a2-bridge": { label: "A2 Bridge" },
      "swiss-reading": { label: "Swiss Reading" }
    },
    skillTags: {
      "verb-position-2": {
        label: "Verb in Position 2",
        bucket: "a1-core",
        recommendedLessonId: "m1-l1",
        pass2Module: null
      },
      "swiss-reading-a1": {
        label: "Swiss Reading (A1)",
        bucket: "swiss-reading",
        recommendedLessonId: "m1-l5",
        pass2Module: "module-04"
      }
    },
    modules: [
      {
        id: "module-01",
        title: "Module 1",
        status: "active",
        dataPath: "content/module-01.json",
        lessons: [{ id: "m1-l1", title: "Lesson 1" }]
      },
      {
        id: "module-02",
        title: "Module 2",
        status: "upcoming",
        dataPath: "content/module-02.json",
        description: "Upcoming module"
      }
    ]
  };

  const diagnostic = {
    id: "day-0-diagnostic",
    passages: [
      { id: "p-diag-1", title: "Hausordnung", format: "notice", body: "Kein Lärm." }
    ],
    items: [
      {
        id: "diag-01",
        type: "multiple-choice",
        skillTag: "verb-position-2",
        prompt: "Pick",
        choices: ["A", "B"],
        correctIndex: 0,
        explanation: "A"
      },
      {
        id: "diag-02",
        type: "true-false",
        skillTag: "swiss-reading-a1",
        passageId: "p-diag-1",
        prompt: "Ruhe?",
        correct: true,
        explanation: "Yes"
      }
    ],
    writingTask: {
      id: "diag-writing",
      type: "writing-rubric",
      skillTag: "writing-message",
      scenario: "Schreiben Sie.",
      bulletPoints: ["1", "2", "3"],
      targetWords: { min: 25, max: 40 },
      modelAnswer: "Grüezi",
      checklist: [{ id: "c1", label: "Check 1" }]
    }
  };

  const module01 = {
    id: "module-01",
    title: "Module 1",
    lessons: [
      {
        id: "m1-l1",
        title: "Lesson 1",
        passages: [
          { id: "p-m1-1", title: "Zollikon", format: "email", body: "Grüezi" }
        ],
        theory: { title: "Rule", summary: "Verb 2.", examples: [], examTrap: "Trap" },
        quickCheck: [
          {
            id: "m1-l1-qc1",
            type: "true-false",
            skillTag: "verb-position-2",
            prompt: "QC",
            correct: true,
            explanation: "OK"
          }
        ],
        activeDrill: [
          {
            id: "m1-l1-ad1",
            type: "multiple-choice",
            skillTag: "swiss-reading-a1",
            passageId: "p-m1-1",
            prompt: "Wer?",
            choices: ["A", "B"],
            correctIndex: 0,
            explanation: "A"
          }
        ],
        microTransfer: [
          {
            id: "m1-l1-mt1",
            type: "fill-blank",
            skillTag: "verb-position-2",
            prompt: "Fill",
            sentenceTemplate: "Heute ___ ich.",
            mode: "type",
            acceptedAnswers: ["fahre"],
            explanation: "fahre"
          }
        ]
      }
    ]
  };

  const join = (rel) => (prefix ? `${prefix}/${rel}` : rel);
  return {
    [join("content/curriculum.json")]: { ok: true, data: curriculum },
    [join("content/diagnostic.json")]: { ok: true, data: diagnostic },
    [join("content/module-01.json")]: { ok: true, data: module01 },
    [join("content/module-02.json")]: {
      ok: true,
      data: { id: "module-02", title: "Should not be fetched", lessons: [] }
    }
  };
}

test("loadAppContent fetches curriculum, diagnostic, and active modules only (skipping upcoming)", async () => {
  const { fetchImpl, requestedUrls } = createMockFetch(makeFixtureRoutes("."));

  const result = await loadAppContent(fetchImpl, ".");

  assert.deepEqual(requestedUrls.slice().sort(), [
    "./content/curriculum.json",
    "./content/diagnostic.json",
    "./content/module-01.json"
  ]);
  assert.equal(requestedUrls.includes("./content/module-02.json"), false);
  assert.equal(result.curriculum.modules.length, 2);
  assert.equal(result.diagnostic.id, "day-0-diagnostic");
  assert.equal(result.modules.length, 1);
  assert.equal(result.modules[0].id, "module-01");
});

test("loadAppContent indexes lessonsById, itemIndex (with source, lessonId, passageId), and passageIndex", async () => {
  const { fetchImpl } = createMockFetch(makeFixtureRoutes("."));

  const { lessonsById, itemIndex, passageIndex } = await loadAppContent(fetchImpl, ".");

  assert.equal(lessonsById["m1-l1"].title, "Lesson 1");
  assert.equal(lessonsById["m1-l1"].moduleId, "module-01");

  assert.equal(itemIndex["diag-01"].source, "diagnostic");
  assert.equal(itemIndex["diag-01"].lessonId, null);
  assert.equal(itemIndex["diag-01"].passageId, null);

  assert.equal(itemIndex["diag-02"].source, "diagnostic");
  assert.equal(itemIndex["diag-02"].lessonId, null);
  assert.equal(itemIndex["diag-02"].passageId, "p-diag-1");

  assert.equal(itemIndex["diag-writing"].source, "diagnostic");
  assert.equal(itemIndex["diag-writing"].lessonId, null);

  assert.equal(itemIndex["m1-l1-qc1"].source, "module-01");
  assert.equal(itemIndex["m1-l1-qc1"].lessonId, "m1-l1");
  assert.equal(itemIndex["m1-l1-qc1"].passageId, null);

  assert.equal(itemIndex["m1-l1-ad1"].source, "module-01");
  assert.equal(itemIndex["m1-l1-ad1"].lessonId, "m1-l1");
  assert.equal(itemIndex["m1-l1-ad1"].passageId, "p-m1-1");

  assert.equal(itemIndex["m1-l1-mt1"].source, "module-01");
  assert.equal(itemIndex["m1-l1-mt1"].lessonId, "m1-l1");

  assert.equal(passageIndex["p-diag-1"].title, "Hausordnung");
  assert.equal(passageIndex["p-m1-1"].title, "Zollikon");
});

test("loadAppContent resolves relative paths cleanly for trailing-slash and subpath baseUrls", async () => {
  const routesTrailing = makeFixtureRoutes("https://example.test/kde");
  const mock1 = createMockFetch(routesTrailing);
  await loadAppContent(mock1.fetchImpl, "https://example.test/kde/");
  assert.deepEqual(mock1.requestedUrls.slice().sort(), [
    "https://example.test/kde/content/curriculum.json",
    "https://example.test/kde/content/diagnostic.json",
    "https://example.test/kde/content/module-01.json"
  ]);

  const routesDotSlash = makeFixtureRoutes(".");
  const mock2 = createMockFetch(routesDotSlash);
  await loadAppContent(mock2.fetchImpl, "./");
  assert.deepEqual(mock2.requestedUrls.slice().sort(), [
    "./content/curriculum.json",
    "./content/diagnostic.json",
    "./content/module-01.json"
  ]);
});

test("loadAppContent throws a clear Error when any HTTP fetch returns !res.ok", async () => {
  const badCurriculum = makeFixtureRoutes(".");
  badCurriculum["./content/curriculum.json"] = { ok: false, status: 404, statusText: "Not Found" };
  await assert.rejects(
    () => loadAppContent(createMockFetch(badCurriculum).fetchImpl, "."),
    /content\/curriculum\.json.*404/i
  );

  const badDiagnostic = makeFixtureRoutes(".");
  badDiagnostic["./content/diagnostic.json"] = { ok: false, status: 503, statusText: "Unavailable" };
  await assert.rejects(
    () => loadAppContent(createMockFetch(badDiagnostic).fetchImpl, "."),
    /content\/diagnostic\.json.*503/i
  );

  const badModule = makeFixtureRoutes(".");
  badModule["./content/module-01.json"] = { ok: false, status: 500, statusText: "Server Error" };
  await assert.rejects(
    () => loadAppContent(createMockFetch(badModule).fetchImpl, "."),
    /content\/module-01\.json.*500/i
  );
});

test("loadAppContent throws when an active module omits dataPath", async () => {
  const routes = makeFixtureRoutes(".");
  routes["./content/curriculum.json"].data.modules[0] = {
    id: "module-01",
    title: "Broken active module",
    status: "active"
  };

  await assert.rejects(
    () => loadAppContent(createMockFetch(routes).fetchImpl, "."),
    /module-01.*dataPath/i
  );
});

test("loadAppContent loads and indexes the real content/*.json files cleanly", async () => {
  const rootDir = process.cwd();
  const fsFetch = async (url) => {
    const cleanRel = url.replace(/^\.\//, "");
    const absPath = resolve(rootDir, cleanRel);
    const raw = await readFile(absPath, "utf8");
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      async json() {
        return JSON.parse(raw);
      }
    };
  };

  const content = await loadAppContent(fsFetch, ".");

  assert.equal(content.modules.length, 1);
  assert.equal(Object.keys(content.lessonsById).length, 5);
  assert.equal(content.itemIndex["diag-13"].passageId, "p-diag-haus");
  assert.equal(content.itemIndex["m1-l5-ad4"].passageId, "p-m1-l5-verwaltung");
  assert.equal(content.itemIndex["m1-l5-ad4"].lessonId, "m1-l5");
  assert.equal(content.itemIndex["m1-l5-mt1"].type, "writing-rubric");
  assert.ok(content.passageIndex["p-diag-haus"]);
  assert.ok(content.passageIndex["p-diag-gemeinde"]);
  assert.ok(content.passageIndex["p-m1-l5-verwaltung"]);
});
