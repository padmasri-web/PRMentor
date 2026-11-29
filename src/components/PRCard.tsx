"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  MessageSquare,
  StickyNote,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import type { PRItem } from "@/lib/types";

interface PRCardProps {
  pr: PRItem;
  note: string;
  readOnly?: boolean;
  onSaveNote: (prKey: string, note: string) => Promise<void>;
}

function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs)) return "";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function renderStatusBadge(pr: PRItem) {
  if (pr.state === "MERGED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-300">
        <GitMerge className="h-3 w-3" />
        Merged
      </span>
    );
  }
  if (pr.state === "CLOSED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
        <GitPullRequestClosed className="h-3 w-3" />
        Closed
      </span>
    );
  }
  if (pr.isDraft) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-600/60 bg-slate-700/40 px-2.5 py-0.5 text-[11px] font-semibold text-slate-300">
        <GitPullRequest className="h-3 w-3" />
        Draft
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
      <GitPullRequest className="h-3 w-3" />
      Open
    </span>
  );
}

function safeHexColor(hex: string): string {
  return /^[0-9a-fA-F]{6}$/.test(hex) ? `#${hex}` : "#64748b";
}

export function PRCard({
  pr,
  note,
  readOnly = false,
  onSaveNote,
}: PRCardProps) {
  const prKey = `${pr.repo}#${pr.number}`;
  const [editingNote, setEditingNote] = useState(false);
  const [draftNote, setDraftNote] = useState(note);
  const [savingNote, setSavingNote] = useState(false);

  async function handleSave() {
    setSavingNote(true);
    try {
      await onSaveNote(prKey, draftNote);
      setEditingNote(false);
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <article className="group/card rounded-2xl border border-slate-800/90 bg-[#0e1420]/90 p-4 shadow-sm transition-all hover:border-slate-700 hover:bg-[#111927]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {renderStatusBadge(pr)}

            <span className="rounded-md border border-slate-800 bg-slate-900/90 px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {pr.repo}
              <span className="text-slate-500">#{pr.number}</span>
            </span>

            {pr.actionNeeded && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                {pr.actionNeeded}
              </span>
            )}

            {pr.reviewDecision === "APPROVED" && pr.state === "OPEN" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Approved
              </span>
            )}

            {pr.ciStatus === "SUCCESS" && pr.state === "OPEN" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                CI Passed
              </span>
            )}
            {(pr.ciStatus === "FAILURE" || pr.ciStatus === "ERROR") &&
              pr.state === "OPEN" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-300">
                  <XCircle className="h-3 w-3" />
                  CI Failed
                </span>
              )}
            {pr.ciStatus === "PENDING" && pr.state === "OPEN" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-300">
                <Clock className="h-3 w-3" />
                CI Running
              </span>
            )}
          </div>

          <a
            href={pr.url}
            target="_blank"
            rel="noopener noreferrer"
            className="group/link inline-flex items-start gap-1.5 text-[15px] font-semibold leading-snug text-slate-100 transition hover:text-indigo-300"
          >
            <span>{pr.title}</span>
            <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-500 transition group-hover/link:translate-x-0.5 group-hover/link:text-indigo-300" />
          </a>

          {pr.labels.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {pr.labels.map((label) => {
                const color = safeHexColor(label.color);
                return (
                  <span
                    key={label.name}
                    style={{
                      borderColor: `${color}45`,
                      backgroundColor: `${color}18`,
                      color: "#e2e8f0",
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  >
                    <span
                      style={{ backgroundColor: color }}
                      className="h-1.5 w-1.5 rounded-full"
                    />
                    {label.name}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-row items-center justify-between gap-3 text-xs text-slate-400 sm:flex-col sm:items-end sm:gap-1.5">
          {pr.additions !== null && pr.deletions !== null && (
            <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-2 py-0.5 font-mono text-[11px] tabular-nums">
              <span className="text-emerald-400">+{pr.additions}</span>{" "}
              <span className="text-slate-600">/</span>{" "}
              <span className="text-rose-400">-{pr.deletions}</span>
            </div>
          )}
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageSquare className="h-3 w-3 text-slate-500" />
              {pr.commentsCount}
            </span>
            <span className="tabular-nums">
              {pr.state === "MERGED" && pr.mergedAt
                ? `Merged ${formatRelativeDate(pr.mergedAt)}`
                : pr.state === "CLOSED" && pr.closedAt
                  ? `Closed ${formatRelativeDate(pr.closedAt)}`
                  : `Updated ${formatRelativeDate(pr.updatedAt)}`}
            </span>
          </div>
        </div>
      </div>

      {(!readOnly || Boolean(note)) && (
        <div
          className={`mt-3 border-t border-slate-800/70 pt-2.5 ${
            !note && !editingNote
              ? "opacity-70 transition-opacity group-hover/card:opacity-100"
              : ""
          }`}
        >
          {!readOnly && editingNote ? (
            <div className="space-y-2">
              <textarea
                rows={2}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="Personal note (e.g. 'Follow up after maintainer review')"
                className="w-full rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDraftNote(note);
                    setEditingNote(false);
                  }}
                  className="rounded-md px-2.5 py-1 text-[11px] text-slate-400 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => void handleSave()}
                  className="rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {savingNote ? "Saving..." : "Save Note"}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              {note ? (
                <p className="flex items-center gap-1.5 text-xs text-indigo-200/90">
                  <StickyNote className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                  <span>{note}</span>
                </p>
              ) : (
                <span />
              )}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftNote(note);
                    setEditingNote(true);
                  }}
                  className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-800 hover:text-slate-200"
                >
                  {note ? "Edit note" : "+ Add note"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
