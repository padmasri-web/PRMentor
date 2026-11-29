"use client";

import {
  AlertTriangle,
  ArrowUpRight,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PRItem, PRSyncResponse, PublicConfig } from "@/lib/types";
import { PRCard } from "./PRCard";
import { RepoSidebar } from "./RepoSidebar";

type StatusTab = "ALL" | "OPEN" | "MERGED" | "CLOSED" | "ACTION";
type SortOption = "updated" | "newest" | "oldest";

interface PRMentorDashboardProps {
  initialConfig: PublicConfig;
}

export function PRMentorDashboard({ initialConfig }: PRMentorDashboardProps) {
  const [config, setConfig] = useState<PublicConfig>(initialConfig);
  const [syncData, setSyncData] = useState<PRSyncResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [statusTab, setStatusTab] = useState<StatusTab>("ALL");
  const [activeRepoFilter, setActiveRepoFilter] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("updated");

  const [quickUsername, setQuickUsername] = useState(initialConfig.username);
  const [quickSaving, setQuickSaving] = useState(false);
  const fetchSeqRef = useRef(0);

  const fetchLivePRs = useCallback(async (forceRefresh = false) => {
    const seq = ++fetchSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const url = forceRefresh ? "/api/prs?refresh=true" : "/api/prs";
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json()) as PRSyncResponse & { error?: string };
      if (seq !== fetchSeqRef.current) return;
      if (!res.ok) {
        setError(json.error || "Failed to fetch live PRs from GitHub.");
        return;
      }
      setSyncData(json);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      setError((err as Error).message);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (config.username && config.selectedRepos.length > 0) {
      void fetchLivePRs(false);
    } else {
      fetchSeqRef.current += 1;
      setSyncData(null);
      setLoading(false);
    }
  }, [config.username, config.selectedRepos, config.hasToken, fetchLivePRs]);

  async function handleQuickUsernameSave(e: React.FormEvent) {
    e.preventDefault();
    if (!quickUsername.trim()) return;
    setQuickSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: quickUsername.trim() }),
      });
      const json = (await res.json()) as PublicConfig & { error?: string };
      if (!res.ok) {
        setError(json.error || "Failed to save username.");
        return;
      }
      setConfig(json);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setQuickSaving(false);
    }
  }

  async function handleSaveNote(prKey: string, note: string) {
    const res = await fetch("/api/notes", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prKey, note }),
    });
    const json = (await res.json()) as {
      notes?: Record<string, string>;
      error?: string;
    };
    if (res.ok && json.notes) {
      setConfig((prev) => ({ ...prev, notes: json.notes! }));
    }
  }

  const filteredPRs = useMemo(() => {
    const items = syncData?.prs ?? [];
    const q = searchText.trim().toLowerCase();

    const filtered = items.filter((pr: PRItem) => {
      if (
        activeRepoFilter &&
        pr.repo.toLowerCase() !== activeRepoFilter.toLowerCase()
      ) {
        return false;
      }
      if (statusTab === "OPEN" && pr.state !== "OPEN") return false;
      if (statusTab === "MERGED" && pr.state !== "MERGED") return false;
      if (statusTab === "CLOSED" && pr.state !== "CLOSED") return false;
      if (statusTab === "ACTION" && !pr.actionNeeded) return false;

      if (q) {
        const matches =
          pr.title.toLowerCase().includes(q) ||
          pr.repo.toLowerCase().includes(q) ||
          `#${pr.number}`.includes(q);
        if (!matches) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "newest") {
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      }
      if (sortBy === "oldest") {
        return Date.parse(a.createdAt) - Date.parse(b.createdAt);
      }
      return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    });
  }, [syncData, activeRepoFilter, statusTab, searchText, sortBy]);

  const stats = syncData?.stats;

  return (
    <div className="min-h-screen text-slate-100">
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:py-10">
        {!config.username && !config.readOnly && (
          <section className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-6">
            <h2 className="text-base font-semibold text-slate-100">
              Connect your GitHub username to get started
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              PRMentor fetches live pull requests directly from GitHub only for
              the repositories you choose.
            </p>
            <form
              onSubmit={handleQuickUsernameSave}
              className="mt-4 flex max-w-md gap-2"
            >
              <input
                type="text"
                value={quickUsername}
                onChange={(e) => setQuickUsername(e.target.value)}
                placeholder="Your GitHub username (e.g. torvalds)"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={quickSaving || !quickUsername.trim()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                {quickSaving ? "Saving..." : "Continue"}
              </button>
            </form>
          </section>
        )}

        {/* Compact Profile Context Strip (no utility header clutter) */}
        {config.username && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={`https://github.com/${config.username}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-[#0e1420] px-3 py-1 text-xs font-semibold text-slate-200 transition hover:border-indigo-500/50 hover:text-indigo-200"
              >
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                <span className="font-mono">@{config.username}</span>
                <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
              </a>
              <span className="text-xs text-slate-400">
                Open-source pull requests across{" "}
                <span className="font-medium text-slate-200">
                  {config.selectedRepos.length}
                </span>{" "}
                selected{" "}
                {config.selectedRepos.length === 1
                  ? "repository"
                  : "repositories"}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              {syncData && (
                <span className="text-[11px] tabular-nums text-slate-500">
                  Updated {new Date(syncData.syncedAt).toLocaleTimeString()}
                </span>
              )}
              <button
                type="button"
                onClick={() => void fetchLivePRs(!config.readOnly)}
                disabled={loading || config.selectedRepos.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0e1420] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-slate-700 hover:text-slate-100 disabled:opacity-40"
                title="Refresh pull requests"
              >
                <RefreshCw
                  className={`h-3 w-3 ${loading ? "animate-spin" : ""}`}
                />
                {loading ? "Syncing" : "Refresh"}
              </button>
            </div>
          </div>
        )}

        {/* KPI Cards */}
        <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
          <button
            type="button"
            onClick={() => setStatusTab("ALL")}
            className={`rounded-2xl border bg-[#0e1420]/90 p-4 text-left transition ${
              statusTab === "ALL"
                ? "border-indigo-500/50 ring-1 ring-indigo-500/20"
                : "border-slate-800/90 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium">Total PRs</span>
              <div className="rounded-lg bg-slate-800/80 p-1.5 text-slate-300">
                <GitPullRequest className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums text-slate-100">
              {stats?.total ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Across selected repos
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusTab("OPEN")}
            className={`rounded-2xl border bg-[#0e1420]/90 p-4 text-left transition ${
              statusTab === "OPEN"
                ? "border-emerald-500/50 ring-1 ring-emerald-500/20"
                : "border-slate-800/90 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-emerald-300">
              <span className="font-medium">Open</span>
              <div className="rounded-lg bg-emerald-500/10 p-1.5 text-emerald-400">
                <GitPullRequest className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums text-emerald-300">
              {stats?.open ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {stats?.draft ?? 0} in draft
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusTab("MERGED")}
            className={`rounded-2xl border bg-[#0e1420]/90 p-4 text-left transition ${
              statusTab === "MERGED"
                ? "border-violet-500/50 ring-1 ring-violet-500/20"
                : "border-slate-800/90 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-violet-300">
              <span className="font-medium">Merged</span>
              <div className="rounded-lg bg-violet-500/10 p-1.5 text-violet-400">
                <GitMerge className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums text-violet-300">
              {stats?.merged ?? 0}
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-slate-800">
                <div
                  style={{ width: `${stats?.mergeRate ?? 0}%` }}
                  className="h-full rounded-full bg-violet-400 transition-all"
                />
              </div>
              <span className="text-[11px] font-medium tabular-nums text-slate-400">
                {stats?.mergeRate ?? 0}%
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusTab("CLOSED")}
            className={`rounded-2xl border bg-[#0e1420]/90 p-4 text-left transition ${
              statusTab === "CLOSED"
                ? "border-rose-500/50 ring-1 ring-rose-500/20"
                : "border-slate-800/90 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-rose-300">
              <span className="font-medium">Closed</span>
              <div className="rounded-lg bg-rose-500/10 p-1.5 text-rose-400">
                <GitPullRequestClosed className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums text-rose-300">
              {stats?.closed ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">Unmerged</p>
          </button>

          <button
            type="button"
            onClick={() => setStatusTab("ACTION")}
            className={`col-span-2 rounded-2xl border bg-[#0e1420]/90 p-4 text-left transition sm:col-span-1 ${
              statusTab === "ACTION"
                ? "border-amber-500/50 ring-1 ring-amber-500/20"
                : "border-slate-800/90 hover:border-slate-700"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-amber-300">
              <span className="font-medium">Needs Action</span>
              <div className="rounded-lg bg-amber-500/10 p-1.5 text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
              </div>
            </div>
            <p className="mt-2.5 text-3xl font-bold tracking-tight tabular-nums text-amber-300">
              {stats?.actionRequired ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Conflicts, CI, or stale
            </p>
          </button>
        </section>

        {syncData?.warnings?.map((warning) => (
          <div
            key={warning}
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
          >
            {warning}
          </div>
        ))}

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <RepoSidebar
              config={config}
              byRepo={stats?.byRepo ?? []}
              activeRepoFilter={activeRepoFilter}
              onSelectRepoFilter={setActiveRepoFilter}
              onConfigChanged={setConfig}
            />
          </div>

          <section className="space-y-4 lg:col-span-8">
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/90 bg-[#0e1420]/90 p-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "ALL", label: "All", count: stats?.total ?? 0 },
                    { id: "OPEN", label: "Open", count: stats?.open ?? 0 },
                    {
                      id: "MERGED",
                      label: "Merged",
                      count: stats?.merged ?? 0,
                    },
                    {
                      id: "CLOSED",
                      label: "Closed",
                      count: stats?.closed ?? 0,
                    },
                    {
                      id: "ACTION",
                      label: "Action Needed",
                      count: stats?.actionRequired ?? 0,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                      statusTab === tab.id
                        ? "bg-indigo-600 text-white shadow-sm"
                        : "bg-slate-900/80 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                        statusTab === tab.id
                          ? "bg-indigo-500/60 text-white"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filter title or #..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950/70 py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort pull requests"
                  className="rounded-xl border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="updated">Recently Updated</option>
                  <option value="newest">Newest Created</option>
                  <option value="oldest">Oldest Created</option>
                </select>
              </div>
            </div>

            {syncData && (
              <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
                <span>
                  Showing{" "}
                  <span className="font-semibold text-slate-200">
                    {filteredPRs.length}
                  </span>{" "}
                  of {syncData.prs.length} pull requests
                  {activeRepoFilter ? (
                    <>
                      {" "}
                      in{" "}
                      <span className="font-mono text-indigo-300">
                        {activeRepoFilter}
                      </span>
                    </>
                  ) : (
                    ""
                  )}
                </span>
                {activeRepoFilter && (
                  <button
                    type="button"
                    onClick={() => setActiveRepoFilter(null)}
                    className="text-indigo-400 hover:text-indigo-300"
                  >
                    Clear repo filter
                  </button>
                )}
              </div>
            )}

            {loading && !syncData ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-[#0e1420]/90 py-16 text-center">
                <Loader2 className="h-7 w-7 animate-spin text-indigo-400" />
                <p className="mt-3 text-sm font-medium text-slate-200">
                  Fetching live pull requests from GitHub...
                </p>
              </div>
            ) : !config.username || config.selectedRepos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-[#0e1420]/60 p-10 text-center">
                <GitPullRequest className="mx-auto h-8 w-8 text-slate-600" />
                <h3 className="mt-3 text-sm font-semibold text-slate-200">
                  Ready for your selected repositories
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-400">
                  {config.username
                    ? "Add one or more GitHub repositories in the left panel to pull your live opened, merged, and closed PRs."
                    : "Enter your GitHub username above and add repositories to start tracking live PRs."}
                </p>
              </div>
            ) : filteredPRs.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-[#0e1420]/90 p-10 text-center">
                <p className="text-sm font-medium text-slate-300">
                  No matching pull requests found
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Try switching status tabs, clearing search, or refreshing live
                  data.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredPRs.map((pr) => (
                  <PRCard
                    key={pr.id}
                    pr={pr}
                    note={config.notes[`${pr.repo}#${pr.number}`] ?? ""}
                    readOnly={config.readOnly}
                    onSaveNote={handleSaveNote}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
