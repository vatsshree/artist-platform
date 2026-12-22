import Link from "next/link";
import type { Battle, BattleStatus } from "@/types/arena";

const statusLabels: Record<BattleStatus, string> = {
  OPEN: "Open",
  ACCEPTED: "Accepted",
  READY: "Ready",
  LIVE: "Live",
  SUBMISSION: "Submission",
  READY_FOR_JUDGING: "Ready for judging",
  AUDIENCE_VOTING: "Audience voting",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

interface BattleCardProps {
  battle: Battle;
  currentUserId?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  actionBusy?: boolean;
  loginRequired?: boolean;
}

export function BattleCard({
  battle,
  currentUserId,
  action,
  actionBusy = false,
  loginRequired = false,
}: BattleCardProps) {
  const creatorLabel =
    currentUserId && currentUserId === battle.creatorUserId
      ? "You"
      : "Artist";

  return (
    <article className="flex flex-col justify-between gap-5 rounded-sm border border-stone-200 bg-white p-5 shadow-sm transition-colors hover:border-ember hover:bg-orange-50/50 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-sm px-2 py-1 text-xs font-semibold uppercase tracking-wide ${
              battle.status === "COMPLETED"
                ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                : "bg-stone-100 text-stone-600"
            }`}
          >
            {statusLabels[battle.status]}
          </span>
          <span className="text-xs font-semibold text-black/45">
            {battle.category === "HAND_DRAWN" ? "Hand drawn" : "Digital art"}
          </span>
        </div>
        <h2 className="mt-3 break-words text-lg font-semibold">{battle.title}</h2>
        {battle.description && (
          <p className="mt-2 line-clamp-2 max-w-2xl whitespace-pre-wrap text-sm leading-6 text-black/60">
            {battle.description}
          </p>
        )}
        <p className="mt-3 text-sm text-black/55">
          Created by {creatorLabel} · {battle.durationMinutes} minutes ·{" "}
          {battle.competitionFormat === "CAMERA" ? "Camera" : "Screen sharing"}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link
          href={`/battles/${encodeURIComponent(battle.id)}`}
          className="rounded-full border border-black/15 px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:bg-black/5"
        >
          {battle.status === "COMPLETED"
            ? "View Results"
            : battle.status === "AUDIENCE_VOTING"
              ? "View Voting"
              : battle.status === "READY_FOR_JUDGING"
                ? "View Judging Status"
                : battle.status === "SUBMISSION"
                  ? "View Submission Status"
                  : "View battle"}
        </Link>
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            disabled={actionBusy}
            className="rounded-full bg-ember px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {actionBusy ? "Please wait..." : action.label}
          </button>
        )}
        {loginRequired && (
          <Link
            href="/login"
            className="rounded-full bg-ember px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-orange-600"
          >
            Sign in to accept
          </Link>
        )}
      </div>
    </article>
  );
}
