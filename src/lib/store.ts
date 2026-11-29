import fs from "node:fs/promises";
import path from "node:path";
import type { PublicConfig } from "./types";

interface PersistedData {
  username: string;
  selectedRepos: string[];
  token?: string;
  notes: Record<string, string>;
}

interface RepoConfigFile {
  username?: string;
  selectedRepos?: string[];
}

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "prmentor.json");
const REPO_CONFIG_FILE = path.join(process.cwd(), "config", "repos.json");

const REPO_SLUG_REGEX = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Normalizes a GitHub repository input ("owner/repo" or full GitHub URL)
 * into a canonical "owner/repo" slug, or returns null if invalid.
 */
export function normalizeRepoSlug(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (candidate.startsWith("http://") || candidate.startsWith("https://")) {
    try {
      const parsed = new URL(candidate);
      if (!parsed.hostname.endsWith("github.com")) return null;
      const parts = parsed.pathname.replace(/^\/+|\/+$/g, "").split("/");
      if (parts.length < 2) return null;
      candidate = `${parts[0]}/${parts[1]}`;
    } catch {
      return null;
    }
  }

  candidate = candidate.replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
  if (!REPO_SLUG_REGEX.test(candidate)) return null;
  return candidate;
}

/**
 * Normalizes a GitHub username (strips leading '@' and whitespace).
 */
export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@+/, "");
}

/**
 * Parses a comma-separated list of repository slugs (e.g. from GITHUB_REPOS).
 */
export function parseRepoListEnv(rawValue: string | undefined): string[] {
  if (!rawValue?.trim()) return [];
  const deduped = new Map<string, string>();
  for (const part of rawValue.split(",")) {
    const slug = normalizeRepoSlug(part);
    if (slug && !deduped.has(slug.toLowerCase())) {
      deduped.set(slug.toLowerCase(), slug);
    }
  }
  return Array.from(deduped.values());
}

/**
 * Read-only showcase mode is active in production deployments unless
 * PRMENTOR_ALLOW_EDIT=true, or whenever PRMENTOR_READ_ONLY=true.
 */
export function isReadOnlyMode(): boolean {
  if (process.env.PRMENTOR_READ_ONLY === "true") return true;
  if (process.env.PRMENTOR_ALLOW_EDIT === "true") return false;
  return process.env.NODE_ENV === "production";
}

async function readCommittedRepoConfig(): Promise<RepoConfigFile> {
  try {
    const content = await fs.readFile(REPO_CONFIG_FILE, "utf8");
    const parsed = JSON.parse(content) as RepoConfigFile;
    return {
      username: typeof parsed.username === "string" ? parsed.username : "",
      selectedRepos: Array.isArray(parsed.selectedRepos)
        ? parsed.selectedRepos.filter((r): r is string => typeof r === "string")
        : [],
    };
  } catch {
    return { username: "", selectedRepos: [] };
  }
}

async function readRawData(): Promise<PersistedData> {
  try {
    const content = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(content) as Partial<PersistedData>;
    return {
      username: typeof parsed.username === "string" ? parsed.username : "",
      selectedRepos: Array.isArray(parsed.selectedRepos)
        ? parsed.selectedRepos.filter((r): r is string => typeof r === "string")
        : [],
      token: typeof parsed.token === "string" ? parsed.token : undefined,
      notes:
        parsed.notes && typeof parsed.notes === "object"
          ? (parsed.notes as Record<string, string>)
          : {},
    };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      const committed = await readCommittedRepoConfig();
      return {
        username: normalizeUsername(
          process.env.GITHUB_USERNAME ?? committed.username ?? "",
        ),
        selectedRepos: committed.selectedRepos ?? [],
        notes: {},
      };
    }
    throw err;
  }
}

async function writeRawData(data: PersistedData): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

export async function getResolvedToken(): Promise<{
  token: string | null;
  source: "env" | "local" | "none";
}> {
  const envToken = process.env.GITHUB_TOKEN?.trim();
  if (envToken) {
    return { token: envToken, source: "env" };
  }
  const raw = await readRawData();
  const localToken = raw.token?.trim();
  if (localToken) {
    return { token: localToken, source: "local" };
  }
  return { token: null, source: "none" };
}

export async function getPublicConfig(): Promise<PublicConfig> {
  const raw = await readRawData();
  const committed = await readCommittedRepoConfig();
  const { source } = await getResolvedToken();
  const envRepos = parseRepoListEnv(process.env.GITHUB_REPOS);
  const envUsername = normalizeUsername(process.env.GITHUB_USERNAME ?? "");
  const readOnly = isReadOnlyMode();

  const username =
    envUsername || raw.username || normalizeUsername(committed.username ?? "");

  const selectedRepos =
    envRepos.length > 0
      ? envRepos
      : raw.selectedRepos.length > 0
        ? raw.selectedRepos
        : (committed.selectedRepos ?? []);

  return {
    username,
    selectedRepos,
    hasToken: source !== "none",
    tokenSource: source,
    notes: raw.notes,
    readOnly,
    reposManagedByEnv: envRepos.length > 0,
  };
}

export async function updateConfig(updates: {
  username?: string;
  token?: string | null;
  selectedRepos?: string[];
}): Promise<PublicConfig> {
  const raw = await readRawData();

  if (typeof updates.username === "string") {
    raw.username = normalizeUsername(updates.username);
  }
  if (updates.token === null) {
    delete raw.token;
  } else if (typeof updates.token === "string" && updates.token.trim()) {
    raw.token = updates.token.trim();
  }
  if (Array.isArray(updates.selectedRepos)) {
    const deduped = new Map<string, string>();
    for (const item of updates.selectedRepos) {
      const slug = normalizeRepoSlug(item);
      if (slug) {
        deduped.set(slug.toLowerCase(), slug);
      }
    }
    raw.selectedRepos = Array.from(deduped.values());
  }

  await writeRawData(raw);
  return getPublicConfig();
}

export async function addSelectedRepo(repoSlug: string): Promise<PublicConfig> {
  const slug = normalizeRepoSlug(repoSlug);
  if (!slug) {
    throw new Error("Invalid repository format. Use owner/repo or a GitHub URL.");
  }
  const raw = await readRawData();
  const exists = raw.selectedRepos.some(
    (r) => r.toLowerCase() === slug.toLowerCase(),
  );
  if (!exists) {
    raw.selectedRepos.push(slug);
    await writeRawData(raw);
  }
  return getPublicConfig();
}

export async function removeSelectedRepo(repoSlug: string): Promise<PublicConfig> {
  const raw = await readRawData();
  raw.selectedRepos = raw.selectedRepos.filter(
    (r) => r.toLowerCase() !== repoSlug.trim().toLowerCase(),
  );
  await writeRawData(raw);
  return getPublicConfig();
}

export async function setPRNote(
  prKey: string,
  note: string,
): Promise<Record<string, string>> {
  const raw = await readRawData();
  const trimmed = note.trim();
  if (!trimmed) {
    delete raw.notes[prKey];
  } else {
    raw.notes[prKey] = trimmed;
  }
  await writeRawData(raw);
  return raw.notes;
}
