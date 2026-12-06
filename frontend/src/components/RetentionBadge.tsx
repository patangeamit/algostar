import { CheckCircle2, Clock } from "lucide-react";
import type { ProblemRetention } from "../types/api";

interface RetentionBadgeProps {
  retention?: ProblemRetention;
  compact?: boolean;
}

export function RetentionBadge({ retention, compact = false }: RetentionBadgeProps) {
  if (!retention || retention.status === "UNSOLVED") {
    if (compact) {
      return <span style={{ color: "var(--text-muted)" }}>—</span>;
    }
    return (
      <span className="badge" style={{ color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
        Unsolved · {retention ? `${retention.retention_days}d window` : ""}
      </span>
    );
  }

  if (retention.status === "SOLVED") {
    const daysText =
      retention.days_remaining !== null ? `${retention.days_remaining}d left` : "Retained";
    return (
      <span
        className="badge badge--success"
        title={
          retention.expires_at
            ? `Solved ${retention.solve_count}x · Expires ${new Date(retention.expires_at).toLocaleString()}`
            : undefined
        }
      >
        <CheckCircle2 size={13} />
        {compact ? daysText : `Solved · ${daysText}`}
      </span>
    );
  }

  return (
    <span
      className="badge badge--warning"
      title={
        retention.last_solved_at
          ? `Last solved ${new Date(retention.last_solved_at).toLocaleString()} · Needs revision`
          : "Needs revision"
      }
    >
      <Clock size={13} />
      {compact ? "Due" : "Due for revision"}
    </span>
  );
}
