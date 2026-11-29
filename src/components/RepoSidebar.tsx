"use client";

import {
  ExternalLink,
  FolderGit2,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { PublicConfig, RepoSummary } from "@/lib/types";

interface RepoSidebarProps {
  config: PublicConfig;
  byRepo: RepoSummary[];
  activeRepoFilter: string | null;
  onSelectRepoFilter: (repo: string | null) => void;
  onConfigChanged: (updated: PublicConfig) => void;
}

export function RepoSidebar({
  config,
  byRepo,
  activeRepoFilter,
  onSelectRepoFilter,
  onConfigChanged,
}: RepoSidebarProps) {
  const [repoInput, setRepoInput] = useState("");
  const [adding, setAdding] = useState(false);
  const [removingSlug, setRemovingSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleAddRepo() {
    const target = repoInput.trim();
    if (!target) return;

    setAdding(true);
    setError(null);
    try {
      const res = await fetch("/api/repos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: target }),
      });
      const json = (await res.json()) as {
        config?: PublicConfig;
        error?: string;
      };
      if (!res.ok || !json.config) {
        setError(json.error || "Could not add repository.");
        return;
      }
      setRepoInput("");
      onConfigChanged(json.config);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function handleRemoveRepo(repoSlug: string) {
    setRemovingSlug(repoSlug);
    setError(null);
    try {
      const res = await fetch("/api/repos", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo: repoSlug }),
      });
      const json = (await res.json()) as {
        config?: PublicConfig;
        error?: string;
      };
      if (!res.ok || !json.config) {
        setError(json.error || "Could not remove repository.");
        return;
      }
      if (activeRepoFilter?.toLowerCase() === repoSlug.toLowerCase()) {
        onSelectRepoFilter(null);
      }
      onConfigChanged(json.config);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRemovingSlug(null);
    }
  }

  const summaryMap = new Map(byRepo.map((r) => [r.repo.toLowerCase(), r]));
  const canEditRepos = !config.readOnly && !config.reposManagedByEnv;
  const totalTrackedPRs = byRepo.reduce((sum, r) => sum + r.total, 0);

  return (
    <aside className="space-y-4">
      <div className="rounded-2xl border border-slate-800/90 bg-[#0e1420]/90 p-4 shadow-sm">
        <div className="mb-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderGit2 className="h-4 w-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Repositories
            </h2>
          </div>
          <span className="rounded-full border border-slate-800 bg-slate-900 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-300">
            {config.selectedRepos.length}
          </span>
        </div>

        {canEditRepos && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddRepo();
            }}
            className="mb-3.5 flex gap-2"
          >
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="owner/repo or GitHub URL"
              className="min-w-0 flex-1 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={adding || !repoInput.trim()}
              className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {adding ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              Add
            </button>
          </form>
        )}

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="space-y-2">
          {config.selectedRepos.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-400">
              No repositories selected yet.
            </p>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onSelectRepoFilter(null)}
                className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition ${
                  activeRepoFilter === null
                    ? "border-indigo-500/50 bg-indigo-500/12 text-indigo-100 shadow-sm"
                    : "border-slate-800/80 bg-slate-950/40 text-slate-300 hover:border-slate-700 hover:bg-slate-900/60"
                }`}
              >
                <span className="font-semibold">All Selected Repos</span>
                <span className="rounded-md bg-slate-900/80 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-300">
                  {totalTrackedPRs} PRs
                </span>
              </button>

              {config.selectedRepos.map((repoSlug) => {
                const stats = summaryMap.get(repoSlug.toLowerCase());
                const isSelected =
                  activeRepoFilter?.toLowerCase() === repoSlug.toLowerCase();
                const [owner, name] = repoSlug.split("/");
                const total = stats?.total ?? 0;
                const openPct = total > 0 ? ((stats?.open ?? 0) / total) * 100 : 0;
                const mergedPct =
                  total > 0 ? ((stats?.merged ?? 0) / total) * 100 : 0;
                const closedPct =
                  total > 0 ? ((stats?.closed ?? 0) / total) * 100 : 0;

                return (
                  <div
                    key={repoSlug}
                    className={`group rounded-xl border p-3 transition ${
                      isSelected
                        ? "border-indigo-500/50 bg-indigo-500/10"
                        : "border-slate-800/80 bg-slate-950/40 hover:border-slate-700 hover:bg-slate-900/50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          onSelectRepoFilter(isSelected ? null : repoSlug)
                        }
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="truncate font-mono text-xs">
                          <span className="text-slate-400">{owner}/</span>
                          <span className="font-semibold text-slate-100">
                            {name}
                          </span>
                        </p>

                        <div className="mt-2 flex flex-wrap items-center gap-2.5 text-[11px] tabular-nums">
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            {stats?.open ?? 0} open
                          </span>
                          <span className="inline-flex items-center gap-1 text-violet-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                            {stats?.merged ?? 0} merged
                          </span>
                          <span className="inline-flex items-center gap-1 text-rose-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                            {stats?.closed ?? 0} closed
                          </span>
                        </div>

                        {total > 0 && (
                          <div className="mt-2 flex h-1 w-full overflow-hidden rounded-full bg-slate-800/90">
                            {openPct > 0 && (
                              <div
                                style={{ width: `${openPct}%` }}
                                className="bg-emerald-400"
                              />
                            )}
                            {mergedPct > 0 && (
                              <div
                                style={{ width: `${mergedPct}%` }}
                                className="bg-violet-400"
                              />
                            )}
                            {closedPct > 0 && (
                              <div
                                style={{ width: `${closedPct}%` }}
                                className="bg-rose-400"
                              />
                            )}
                          </div>
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <a
                          href={`https://github.com/${repoSlug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-md p-1 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
                          title={`Open ${repoSlug} on GitHub`}
                          aria-label={`Open ${repoSlug} on GitHub`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>

                        {canEditRepos && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveRepo(repoSlug)}
                            disabled={removingSlug === repoSlug}
                            className="rounded-md p-1 text-slate-500 opacity-60 transition hover:bg-rose-500/10 hover:text-rose-400 group-hover:opacity-100"
                            aria-label={`Remove ${repoSlug}`}
                            title={`Stop tracking ${repoSlug}`}
                          >
                            {removingSlug === repoSlug ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>
    </aside>
  );
}
