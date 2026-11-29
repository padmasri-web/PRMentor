import type { PRItem, PRStats, RepoSummary } from "./types";

const STALE_DAYS_THRESHOLD = 7;

/**
 * Determines whether an open PR currently needs the contributor's attention.
 */
export function computeActionNeeded(
  pr: Pick<
    PRItem,
    "state" | "isDraft" | "mergeable" | "reviewDecision" | "ciStatus" | "updatedAt"
  >,
  nowMs: number = Date.now(),
): string | null {
  if (pr.state !== "OPEN") return null;

  if (pr.mergeable === "CONFLICTING") {
    return "Merge conflict";
  }
  if (pr.reviewDecision === "CHANGES_REQUESTED") {
    return "Changes requested";
  }
  if (pr.ciStatus === "FAILURE" || pr.ciStatus === "ERROR") {
    return "Failing CI";
  }

  const updatedMs = Date.parse(pr.updatedAt);
  if (!pr.isDraft && Number.isFinite(updatedMs)) {
    const daysSinceUpdate = (nowMs - updatedMs) / (1000 * 60 * 60 * 24);
    if (daysSinceUpdate >= STALE_DAYS_THRESHOLD) {
      return `Stale (${Math.floor(daysSinceUpdate)}d)`;
    }
  }

  return null;
}

/**
 * Computes overall and per-repository PR counts and merge rates strictly
 * for the tracked repositories.
 */
export function computePRStats(
  prs: PRItem[],
  selectedRepos: string[],
): PRStats {
  const repoMap = new Map<string, RepoSummary>();

  for (const repo of selectedRepos) {
    repoMap.set(repo.toLowerCase(), {
      repo,
      total: 0,
      open: 0,
      draft: 0,
      merged: 0,
      closed: 0,
      mergeRate: 0,
    });
  }

  let open = 0;
  let draft = 0;
  let merged = 0;
  let closed = 0;
  let actionRequired = 0;

  for (const pr of prs) {
    const key = pr.repo.toLowerCase();
    let summary = repoMap.get(key);
    if (!summary) {
      summary = {
        repo: pr.repo,
        total: 0,
        open: 0,
        draft: 0,
        merged: 0,
        closed: 0,
        mergeRate: 0,
      };
      repoMap.set(key, summary);
    }

    summary.total += 1;
    if (pr.state === "OPEN") {
      open += 1;
      summary.open += 1;
      if (pr.isDraft) {
        draft += 1;
        summary.draft += 1;
      }
      if (pr.actionNeeded) {
        actionRequired += 1;
      }
    } else if (pr.state === "MERGED") {
      merged += 1;
      summary.merged += 1;
    } else {
      closed += 1;
      summary.closed += 1;
    }
  }

  const byRepo = Array.from(repoMap.values()).map((entry) => {
    const resolved = entry.merged + entry.closed;
    return {
      ...entry,
      mergeRate: resolved > 0 ? Math.round((entry.merged / resolved) * 100) : 0,
    };
  });

  const resolvedTotal = merged + closed;
  const mergeRate =
    resolvedTotal > 0 ? Math.round((merged / resolvedTotal) * 100) : 0;

  return {
    total: prs.length,
    open,
    draft,
    merged,
    closed,
    mergeRate,
    actionRequired,
    byRepo,
  };
}
