export type ProblemDifficulty = "EASY" | "MEDIUM" | "HARD";

export type RetentionStatus = "UNSOLVED" | "SOLVED" | "DUE";

export interface ProblemRetention {
  status: RetentionStatus;
  last_solved_at: string | null;
  expires_at: string | null;
  solve_count: number;
  retention_days: number;
  days_remaining: number | null;
}

export interface RetentionSummary {
  total_problems: number;
  solved_count: number;
  due_count: number;
  unsolved_count: number;
  retention_rate: number;
  retention_days_by_difficulty: Record<ProblemDifficulty, number>;
}

export type ProgrammingLanguage = "python" | "java" | "cpp";

export type SubmissionStatus =
  | "PENDING"
  | "QUEUED"
  | "RUNNING"
  | "ACCEPTED"
  | "WRONG_ANSWER"
  | "COMPILATION_ERROR"
  | "RUNTIME_ERROR"
  | "TIME_LIMIT_EXCEEDED"
  | "MEMORY_LIMIT_EXCEEDED"
  | "INTERNAL_ERROR"
  | "FAILED"
  | "CANCELLED";

export interface SampleTestCase {
  id: number;
  input: string;
  expected_output: string;
  weight: number | null;
}

export interface Problem {
  id: number;
  title: string;
  slug: string;
  description: string;
  guide?: string;
  difficulty: ProblemDifficulty;
  constraints: string;
  tags: string[];
  is_published: boolean;
  sample_test_cases: SampleTestCase[];
  retention?: ProblemRetention;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export type ThemeMode = "dark" | "light";

export interface UserProfile {
  id: number;
  email: string;
  theme: ThemeMode;
}

export interface TokenPair {
  access: string;
  refresh: string;
}

export interface RegisteredUser {
  id: number;
  email: string;
  theme?: ThemeMode;
}

export interface SubmissionDetail {
  id: string;
  problem_id: number;
  language: ProgrammingLanguage | string;
  code?: string;
  status: SubmissionStatus;
  execution_time_ms: number | null;
  memory_usage_kb: number | null;
  error_output: string;
  test_cases_passed: number;
  total_test_cases: number;
  created_at: string;
  updated_at: string;
}

export interface CreateSubmissionPayload {
  problem_id: number;
  language: ProgrammingLanguage;
  code: string;
}

export interface HealthResponse {
  status: "healthy" | "unhealthy";
  database: "connected" | "disconnected";
}
