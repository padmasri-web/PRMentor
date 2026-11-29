import assert from "node:assert/strict";
import test from "node:test";
import { buildSearchBatches } from "../github";
import { computeActionNeeded, computePRStats } from "../stats";
import {
  isReadOnlyMode,
  normalizeRepoSlug,
  parseRepoListEnv,
} from "../store";
import type { PRItem } from "../types";

test("normalizeRepoSlug handles owner/repo and GitHub URLs", () => {
  assert.equal(normalizeRepoSlug("vercel/next.js"), "vercel/next.js");
  assert.equal(
    normalizeRepoSlug("https://github.com/facebook/react/"),
    "facebook/react",
  );
  assert.equal(
    normalizeRepoSlug("https://github.com/expressjs/express.git"),
    "expressjs/express",
  );
  assert.equal(normalizeRepoSlug("invalid-slug"), null);
  assert.equal(normalizeRepoSlug("https://gitlab.com/a/b"), null);
});

test("buildSearchBatches respects max query length", () => {
  const repos = [
    "vercel/next.js",
    "facebook/react",
    "tailwindlabs/tailwindcss",
    "microsoft/typescript",
    "nodejs/node",
    "biomejs/biome",
    "tanstack/query",
  ];
  const batches = buildSearchBatches("octocat", repos, 110);
  assert.ok(batches.length >= 2);
  for (const q of batches) {
    assert.ok(q.length <= 110, `Query exceeded limit: ${q.length}`);
    assert.ok(q.startsWith("is:pr author:octocat repo:"));
  }
  const joined = batches.join(" ");
  for (const repo of repos) {
    assert.ok(joined.includes(`repo:${repo}`), `Missing ${repo}`);
  }
});

test("computeActionNeeded prioritizes conflicts, changes requested, CI, and stale", () => {
  const now = Date.parse("2026-11-29T12:00:00Z");
  const base = {
    state: "OPEN" as const,
    isDraft: false,
    mergeable: "MERGEABLE" as const,
    reviewDecision: null,
    ciStatus: "SUCCESS" as const,
    updatedAt: "2026-11-28T12:00:00Z",
  };

  assert.equal(computeActionNeeded(base, now), null);
  assert.equal(
    computeActionNeeded({ ...base, mergeable: "CONFLICTING" }, now),
    "Merge conflict",
  );
  assert.equal(
    computeActionNeeded(
      { ...base, reviewDecision: "CHANGES_REQUESTED" },
      now,
    ),
    "Changes requested",
  );
  assert.equal(
    computeActionNeeded({ ...base, ciStatus: "FAILURE" }, now),
    "Failing CI",
  );
  assert.equal(
    computeActionNeeded({ ...base, updatedAt: "2026-11-19T12:00:00Z" }, now),
    "Stale (10d)",
  );
  assert.equal(
    computeActionNeeded(
      { ...base, state: "MERGED", mergeable: "CONFLICTING" },
      now,
    ),
    null,
  );
});

test("computePRStats calculates counts and per-repo breakdown accurately", () => {
  const mkPR = (overrides: Partial<PRItem>): PRItem => ({
    id: Math.random().toString(),
    number: 1,
    title: "Test PR",
    url: "https://github.com/a/b/pull/1",
    repo: "a/b",
    state: "OPEN",
    isDraft: false,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-25T00:00:00Z",
    mergedAt: null,
    closedAt: null,
    additions: 10,
    deletions: 2,
    commentsCount: 0,
    reviewDecision: null,
    ciStatus: "SUCCESS",
    mergeable: "MERGEABLE",
    labels: [],
    author: "octocat",
    actionNeeded: null,
    ...overrides,
  });

  const prs: PRItem[] = [
    mkPR({ repo: "vercel/next.js", state: "OPEN", actionNeeded: "Failing CI" }),
    mkPR({ repo: "vercel/next.js", state: "MERGED" }),
    mkPR({ repo: "vercel/next.js", state: "MERGED" }),
    mkPR({ repo: "vercel/next.js", state: "CLOSED" }),
    mkPR({ repo: "facebook/react", state: "OPEN", isDraft: true }),
  ];

  const stats = computePRStats(prs, [
    "vercel/next.js",
    "facebook/react",
    "empty/repo",
  ]);

  assert.equal(stats.total, 5);
  assert.equal(stats.open, 2);
  assert.equal(stats.draft, 1);
  assert.equal(stats.merged, 2);
  assert.equal(stats.closed, 1);
  assert.equal(stats.actionRequired, 1);
  assert.equal(stats.mergeRate, 67);
  assert.equal(stats.byRepo.length, 3);
  assert.equal(stats.byRepo[0].repo, "vercel/next.js");
  assert.equal(stats.byRepo[0].mergeRate, 67);
  assert.equal(stats.byRepo[2].repo, "empty/repo");
  assert.equal(stats.byRepo[2].total, 0);
});

test("parseRepoListEnv normalizes and deduplicates comma-separated repos", () => {
  assert.deepEqual(
    parseRepoListEnv(
      "jaegertracing/jaeger, https://github.com/jaegertracing/jaeger-ui , Jaegertracing/Jaeger, invalid",
    ),
    ["jaegertracing/jaeger", "jaegertracing/jaeger-ui"],
  );
  assert.deepEqual(parseRepoListEnv(undefined), []);
});

test("isReadOnlyMode respects explicit env flags", () => {
  const prevReadOnly = process.env.PRMENTOR_READ_ONLY;
  try {
    process.env.PRMENTOR_READ_ONLY = "true";
    assert.equal(isReadOnlyMode(), true);
  } finally {
    if (prevReadOnly === undefined) {
      delete process.env.PRMENTOR_READ_ONLY;
    } else {
      process.env.PRMENTOR_READ_ONLY = prevReadOnly;
    }
  }
});
