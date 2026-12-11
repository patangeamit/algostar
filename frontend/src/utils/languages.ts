import type { Problem, ProgrammingLanguage, SubmissionStatus } from "../types/api";

export interface LanguageOption {
  id: ProgrammingLanguage;
  label: string;
  extension: string;
  template: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    id: "python",
    label: "Python 3",
    extension: "solution.py",
    template: `import sys


def solve() -> None:
    data = sys.stdin.read().strip()
    if not data:
        return
    # Write your solution here
    print(data)


if __name__ == "__main__":
    solve()
`,
  },
  {
    id: "cpp",
    label: "C++ 20",
    extension: "solution.cpp",
    template: `#include <iostream>
#include <string>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    // Write your solution here
    return 0;
}
`,
  },
  {
    id: "java",
    label: "Java 21",
    extension: "Main.java",
    template: `import java.io.BufferedReader;
import java.io.InputStreamReader;

public class Main {
    public static void main(String[] args) throws Exception {
        BufferedReader reader = new BufferedReader(new InputStreamReader(System.in));
        // Write your solution here
    }
}
`,
  },
];

export function getLanguageOption(id: ProgrammingLanguage): LanguageOption {
  return LANGUAGE_OPTIONS.find((opt) => opt.id === id) ?? LANGUAGE_OPTIONS[0];
}

export function getStarterCode(
  language: ProgrammingLanguage,
  problem?: Problem | null,
): string {
  const custom = problem?.starter_code?.[language];
  if (typeof custom === "string" && custom.trim().length > 0) {
    return custom;
  }
  return getLanguageOption(language).template;
}

export const TERMINAL_SUBMISSION_STATUSES: ReadonlySet<SubmissionStatus> = new Set([
  "ACCEPTED",
  "WRONG_ANSWER",
  "COMPILATION_ERROR",
  "RUNTIME_ERROR",
  "TIME_LIMIT_EXCEEDED",
  "MEMORY_LIMIT_EXCEEDED",
  "INTERNAL_ERROR",
  "FAILED",
  "CANCELLED",
]);

export function formatStatusLabel(status: SubmissionStatus): string {
  return status
    .split("_")
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(" ");
}

export function getStatusTone(
  status: SubmissionStatus,
): "success" | "danger" | "warning" | "pending" {
  if (status === "ACCEPTED") return "success";
  if (status === "PENDING" || status === "QUEUED" || status === "RUNNING") {
    return "pending";
  }
  if (
    status === "TIME_LIMIT_EXCEEDED" ||
    status === "MEMORY_LIMIT_EXCEEDED" ||
    status === "CANCELLED"
  ) {
    return "warning";
  }
  return "danger";
}

export function getDraftStorageKey(slug: string, language: ProgrammingLanguage): string {
  return `algostar.draft.${slug}.${language}`;
}
