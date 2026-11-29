import { computeActionNeeded, computePRStats } from "./stats";
import type {
  CIConclusion,
  PRItem,
  PRState,
  PRSyncResponse,
  RateLimitInfo,
  ReviewDecision,
} from "./types";

const GITHUB_GRAPHQL_URL = "https://api.github.com/graphql";
const GITHUB_REST_URL = "https://api.github.com";
const CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_SEARCH_QUERY_LENGTH = 240;

interface CacheEntry {
  expiresAt: number;
  response: PRSyncResponse;
}

const syncCache = new Map<string, CacheEntry>();

export function invalidatePRCache(): void {
  syncCache.clear();
}

/**
 * Splits selected repositories into search query batches that respect
 * GitHub's 256-character search query limit.
 */
export function buildSearchBatches(
  username: string,
  repos: string[],
  maxLength: number = MAX_SEARCH_QUERY_LENGTH,
): string[] {
  const prefix = `is:pr author:${username}`;
  if (repos.length === 0) return [];

  const batches: string[] = [];
  let current = prefix;

  for (const repo of repos) {
    const qualifier = `repo:${repo}`;
    const candidate = `${current} ${qualifier}`;

    if (candidate.length <= maxLength) {
      current = candidate;
    } else {
      if (current !== prefix) {
        batches.push(current);
      }
      current = `${prefix} ${qualifier}`;
    }
  }

  if (current !== prefix) {
    batches.push(current);
  }

  return batches;
}

const PR_SEARCH_GRAPHQL = `
  query PRMentorSearch($searchQuery: String!, $cursor: String) {
    rateLimit {
      remaining
      limit
      resetAt
    }
    search(query: $searchQuery, type: ISSUE, first: 100, after: $cursor) {
      issueCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        ... on PullRequest {
          id
          number
          title
          url
          state
          isDraft
          createdAt
          updatedAt
          mergedAt
          closedAt
          additions
          deletions
          reviewDecision
          mergeable
          comments {
            totalCount
          }
          author {
            login
          }
          repository {
            nameWithOwner
          }
          labels(first: 6) {
            nodes {
              name
              color
            }
          }
          commits(last: 1) {
            nodes {
              commit {
                statusCheckRollup {
                  state
                }
              }
            }
          }
        }
      }
    }
  }
`;

interface GraphQLPRNode {
  id?: string;
  number?: number;
  title?: string;
  url?: string;
  state?: PRState;
  isDraft?: boolean;
  createdAt?: string;
  updatedAt?: string;
  mergedAt?: string | null;
  closedAt?: string | null;
  additions?: number;
  deletions?: number;
  reviewDecision?: ReviewDecision;
  mergeable?: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
  comments?: { totalCount?: number };
  author?: { login?: string } | null;
  repository?: { nameWithOwner?: string };
  labels?: { nodes?: Array<{ name: string; color: string }> };
  commits?: {
    nodes?: Array<{
      commit?: {
        statusCheckRollup?: { state?: CIConclusion } | null;
      };
    }>;
  };
}

interface GraphQLSearchPayload {
  data?: {
    rateLimit?: RateLimitInfo;
    search?: {
      issueCount: number;
      pageInfo: { hasNextPage: boolean; endCursor: string | null };
      nodes: GraphQLPRNode[];
    };
  };
  errors?: Array<{ message: string }>;
}

async function fetchBatchViaGraphQL(
  searchQuery: string,
  token: string,
  warnings: string[],
): Promise<{ prs: PRItem[]; rateLimit: RateLimitInfo | null }> {
  const prs: PRItem[] = [];
  let cursor: string | null = null;
  let hasNextPage = true;
  let rateLimit: RateLimitInfo | null = null;
  let pageGuard = 0;

  while (hasNextPage && pageGuard < 10) {
    pageGuard += 1;
    const res = await fetch(GITHUB_GRAPHQL_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "PRMentor-App",
      },
      body: JSON.stringify({
        query: PR_SEARCH_GRAPHQL,
        variables: { searchQuery, cursor },
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      const text = await res.text();
      if (res.status === 401) {
        throw new Error(
          "GitHub token is invalid or expired (401 Unauthorized). Please update it in Settings.",
        );
      }
      throw new Error(`GitHub GraphQL error (${res.status}): ${text}`);
    }

    const json = (await res.json()) as GraphQLSearchPayload;
    if (json.errors?.length) {
      throw new Error(json.errors.map((e) => e.message).join("; "));
    }

    const searchData = json.data?.search;
    if (json.data?.rateLimit) {
      rateLimit = json.data.rateLimit;
    }
    if (!searchData) break;

    if (pageGuard === 1 && searchData.issueCount > 1000) {
      warnings.push(
        `A repository batch has ${searchData.issueCount} matching PRs; GitHub caps search results at 1,000 per query.`,
      );
    }

    const nowMs = Date.now();
    for (const node of searchData.nodes) {
      if (!node.id || !node.repository?.nameWithOwner || !node.state) continue;

      const ciState =
        node.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state ?? null;

      const baseItem: PRItem = {
        id: node.id,
        number: node.number ?? 0,
        title: node.title ?? "(untitled)",
        url: node.url ?? "",
        repo: node.repository.nameWithOwner,
        state: node.state,
        isDraft: Boolean(node.isDraft),
        createdAt: node.createdAt ?? new Date().toISOString(),
        updatedAt: node.updatedAt ?? node.createdAt ?? new Date().toISOString(),
        mergedAt: node.mergedAt ?? null,
        closedAt: node.closedAt ?? null,
        additions: typeof node.additions === "number" ? node.additions : null,
        deletions: typeof node.deletions === "number" ? node.deletions : null,
        commentsCount: node.comments?.totalCount ?? 0,
        reviewDecision: node.reviewDecision ?? null,
        ciStatus: ciState,
        mergeable: node.mergeable ?? null,
        labels: node.labels?.nodes ?? [],
        author: node.author?.login ?? "",
        actionNeeded: null,
      };
      baseItem.actionNeeded = computeActionNeeded(baseItem, nowMs);
      prs.push(baseItem);
    }

    hasNextPage = searchData.pageInfo.hasNextPage;
    cursor = searchData.pageInfo.endCursor;
  }

  return { prs, rateLimit };
}

interface RestSearchItem {
  id: number;
  node_id: string;
  number: number;
  title: string;
  html_url: string;
  state: "open" | "closed";
  draft?: boolean;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  comments: number;
  repository_url: string;
  user?: { login?: string } | null;
  labels?: Array<{ name?: string; color?: string }>;
  pull_request?: {
    merged_at?: string | null;
  };
}

function parseRepoFromUrl(repositoryUrl: string): string {
  const marker = "/repos/";
  const idx = repositoryUrl.indexOf(marker);
  return idx >= 0 ? repositoryUrl.slice(idx + marker.length) : repositoryUrl;
}

function parseRestRateLimit(headers: Headers): RateLimitInfo | null {
  const remaining = Number(headers.get("x-ratelimit-remaining"));
  const limit = Number(headers.get("x-ratelimit-limit"));
  const resetEpoch = Number(headers.get("x-ratelimit-reset"));
  if (!Number.isFinite(remaining) || !Number.isFinite(limit)) return null;
  return {
    remaining,
    limit,
    resetAt: Number.isFinite(resetEpoch)
      ? new Date(resetEpoch * 1000).toISOString()
      : new Date().toISOString(),
  };
}

async function fetchBatchViaRest(
  searchQuery: string,
  warnings: string[],
): Promise<{ prs: PRItem[]; rateLimit: RateLimitInfo | null }> {
  const prs: PRItem[] = [];
  let page = 1;
  let rateLimit: RateLimitInfo | null = null;
  let keepGoing = true;

  while (keepGoing && page <= 10) {
    const url = `${GITHUB_REST_URL}/search/issues?q=${encodeURIComponent(searchQuery)}&sort=updated&order=desc&per_page=100&page=${page}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "PRMentor-App",
      },
      cache: "no-store",
    });

    rateLimit = parseRestRateLimit(res.headers) ?? rateLimit;

    if (!res.ok) {
      const text = await res.text();
      if (res.status === 403 || res.status === 429) {
        throw new Error(
          "GitHub public search rate limit reached. Add a GitHub Personal Access Token in Settings to unlock 5,000 requests/hour.",
        );
      }
      throw new Error(`GitHub REST error (${res.status}): ${text}`);
    }

    const json = (await res.json()) as {
      total_count: number;
      items: RestSearchItem[];
    };

    if (page === 1 && json.total_count > 1000) {
      warnings.push(
        `A repository batch has ${json.total_count} matching PRs; GitHub caps search results at 1,000 per query.`,
      );
    }

    const nowMs = Date.now();
    for (const item of json.items) {
      const mergedAt = item.pull_request?.merged_at ?? null;
      const state: PRState = mergedAt
        ? "MERGED"
        : item.state === "open"
          ? "OPEN"
          : "CLOSED";

      const baseItem: PRItem = {
        id: item.node_id || String(item.id),
        number: item.number,
        title: item.title,
        url: item.html_url,
        repo: parseRepoFromUrl(item.repository_url),
        state,
        isDraft: Boolean(item.draft),
        createdAt: item.created_at,
        updatedAt: item.updated_at,
        mergedAt,
        closedAt: item.closed_at,
        additions: null,
        deletions: null,
        commentsCount: item.comments ?? 0,
        reviewDecision: null,
        ciStatus: null,
        mergeable: null,
        labels: (item.labels ?? [])
          .filter((l): l is { name: string; color: string } => Boolean(l.name))
          .map((l) => ({ name: l.name, color: l.color || "64748b" })),
        author: item.user?.login ?? "",
        actionNeeded: null,
      };
      baseItem.actionNeeded = computeActionNeeded(baseItem, nowMs);
      prs.push(baseItem);
    }

    keepGoing = json.items.length === 100 && prs.length < json.total_count;
    page += 1;
  }

  return { prs, rateLimit };
}

/**
 * Fetches live PRs strictly for the user's selected repositories.
 */
export async function fetchLivePRsForSelectedRepos(params: {
  username: string;
  selectedRepos: string[];
  token: string | null;
  forceRefresh?: boolean;
}): Promise<PRSyncResponse> {
  const { username, selectedRepos, token, forceRefresh = false } = params;
  const mode = token ? "graphql" : "rest_public";

  if (!username || selectedRepos.length === 0) {
    return {
      prs: [],
      stats: computePRStats([], selectedRepos),
      syncedAt: new Date().toISOString(),
      mode,
      fromCache: false,
      rateLimit: null,
      warnings: [],
    };
  }

  const normalizedSet = new Set(selectedRepos.map((r) => r.toLowerCase()));
  const cacheKey = `${mode}:${username.toLowerCase()}:${Array.from(normalizedSet).sort().join(",")}`;

  if (!forceRefresh) {
    const cached = syncCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.response,
        fromCache: true,
      };
    }
  }

  const batches = buildSearchBatches(username, selectedRepos);
  const warnings: string[] = [];
  if (!token) {
    warnings.push(
      "Public REST mode active (review status, CI checks, and diff size require a GitHub token in Settings).",
    );
  }

  const allPRsMap = new Map<string, PRItem>();
  let latestRateLimit: RateLimitInfo | null = null;

  for (const batchQuery of batches) {
    const result = token
      ? await fetchBatchViaGraphQL(batchQuery, token, warnings)
      : await fetchBatchViaRest(batchQuery, warnings);

    if (result.rateLimit) {
      latestRateLimit = result.rateLimit;
    }

    for (const pr of result.prs) {
      if (normalizedSet.has(pr.repo.toLowerCase())) {
        allPRsMap.set(pr.id, pr);
      }
    }
  }

  const prs = Array.from(allPRsMap.values()).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );

  const response: PRSyncResponse = {
    prs,
    stats: computePRStats(prs, selectedRepos),
    syncedAt: new Date().toISOString(),
    mode,
    fromCache: false,
    rateLimit: latestRateLimit,
    warnings,
  };

  syncCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    response,
  });

  return response;
}

/**
 * Validates that a GitHub repository exists and returns its canonical owner/repo slug.
 */
export async function validateGitHubRepo(
  repoSlug: string,
  token: string | null,
): Promise<{
  ok: boolean;
  canonicalSlug?: string;
  description?: string | null;
  stars?: number;
  error?: string;
}> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "PRMentor-App",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${GITHUB_REST_URL}/repos/${repoSlug}`, {
    headers,
    cache: "no-store",
  });

  if (res.status === 404) {
    return {
      ok: false,
      error: `Repository "${repoSlug}" was not found on GitHub (or is private without token access).`,
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      error: `Could not verify "${repoSlug}" (GitHub HTTP ${res.status}).`,
    };
  }

  const data = (await res.json()) as {
    full_name: string;
    description: string | null;
    stargazers_count: number;
  };

  return {
    ok: true,
    canonicalSlug: data.full_name,
    description: data.description,
    stars: data.stargazers_count,
  };
}
