export type PRState = "OPEN" | "MERGED" | "CLOSED";

export type ReviewDecision =
  | "APPROVED"
  | "CHANGES_REQUESTED"
  | "REVIEW_REQUIRED"
  | null;

export type CIConclusion =
  | "SUCCESS"
  | "FAILURE"
  | "PENDING"
  | "ERROR"
  | "EXPECTED"
  | null;

export interface PRLabel {
  name: string;
  color: string;
}

export interface PRItem {
  id: string;
  number: number;
  title: string;
  url: string;
  repo: string;
  state: PRState;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
  closedAt: string | null;
  additions: number | null;
  deletions: number | null;
  commentsCount: number;
  reviewDecision: ReviewDecision;
  ciStatus: CIConclusion;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN" | null;
  labels: PRLabel[];
  author: string;
  actionNeeded: string | null;
}

export interface RepoSummary {
  repo: string;
  total: number;
  open: number;
  draft: number;
  merged: number;
  closed: number;
  mergeRate: number;
}

export interface PRStats {
  total: number;
  open: number;
  draft: number;
  merged: number;
  closed: number;
  mergeRate: number;
  actionRequired: number;
  byRepo: RepoSummary[];
}

export interface RateLimitInfo {
  remaining: number;
  limit: number;
  resetAt: string;
}

export interface PublicConfig {
  username: string;
  selectedRepos: string[];
  hasToken: boolean;
  tokenSource: "env" | "local" | "none";
  notes: Record<string, string>;
  readOnly: boolean;
  reposManagedByEnv: boolean;
}

export interface PRSyncResponse {
  prs: PRItem[];
  stats: PRStats;
  syncedAt: string;
  mode: "graphql" | "rest_public";
  fromCache: boolean;
  rateLimit: RateLimitInfo | null;
  warnings: string[];
}
