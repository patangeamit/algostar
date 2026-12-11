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
  starter_code?: Partial<Record<ProgrammingLanguage, string>>;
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
  is_premium: boolean;
  premium_until: string | null;
  is_staff?: boolean;
}

export interface AdminUserSummary {
  id: number;
  email: string;
  is_premium: boolean;
  premium_until: string | null;
  is_staff: boolean;
  is_active: boolean;
  date_joined: string;
}

export interface AdminSetPremiumPayload {
  email?: string;
  user_id?: number;
  is_premium: boolean;
  days?: number | null;
}

export type SystemDesignCategory =
  | "CORE_CONCEPTS"
  | "QUESTION_WALKTHROUGH"
  | "KEY_TECHNOLOGIES"
  | "PATTERNS"
  | "ADVANCED_TOPICS";

export interface SystemDesignArticleSummary {
  id: number;
  title: string;
  slug: string;
  parent_id: number | null;
  parent_slug: string | null;
  category: SystemDesignCategory;
  summary: string;
  tags: string[];
  estimated_read_minutes: number;
  is_premium: boolean;
  is_locked: boolean;
  display_order: number;
  is_published: boolean;
  updated_at: string;
}

export interface SystemDesignTreeNode {
  id: number;
  title: string;
  slug: string;
  parent_id: number | null;
  category: SystemDesignCategory;
  estimated_read_minutes: number;
  is_premium: boolean;
  is_locked: boolean;
  display_order: number;
  children: SystemDesignTreeNode[];
}

export interface SystemDesignArticleDetail extends SystemDesignArticleSummary {
  preview_markdown: string;
  content: string | null;
}

export interface TokenPair {
  access: string;
  refresh: string;
}

export interface GoogleLoginResponse extends TokenPair {
  email: string;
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
