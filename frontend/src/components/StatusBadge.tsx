import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import type { SubmissionStatus } from "../types/api";
import { formatStatusLabel, getStatusTone } from "../utils/languages";

export function StatusBadge({ status }: { status: SubmissionStatus }) {
  const tone = getStatusTone(status);

  return (
    <span className={`badge badge--${tone}`}>
      {tone === "success" && <CheckCircle2 size={13} />}
      {tone === "pending" &&
        (status === "RUNNING" ? (
          <Loader2 size={13} className="spin" />
        ) : (
          <Clock size={13} />
        ))}
      {(tone === "danger" || tone === "warning") && <XCircle size={13} />}
      {formatStatusLabel(status)}
    </span>
  );
}
