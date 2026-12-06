import type { ProblemDifficulty } from "../types/api";

const LABELS: Record<ProblemDifficulty, string> = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
};

export function DifficultyBadge({ difficulty }: { difficulty: ProblemDifficulty }) {
  return (
    <span className={`badge badge--${difficulty.toLowerCase()}`}>
      {LABELS[difficulty] ?? difficulty}
    </span>
  );
}
