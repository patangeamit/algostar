import type {
  AdminSetPremiumPayload,
  AdminUserSummary,
  CreateSubmissionPayload,
  GoogleLoginResponse,
  HealthResponse,
  PaginatedResponse,
  Problem,
  RegisteredUser,
  RetentionSummary,
  SubmissionDetail,
  SystemDesignArticleDetail,
  SystemDesignArticleSummary,
  SystemDesignTreeNode,
  ThemeMode,
  TokenPair,
  UserProfile,
} from "../types/api";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";

const ACCESS_KEY = "algostar.access";
const REFRESH_KEY = "algostar.refresh";
const EMAIL_KEY = "algostar.email";

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export const tokenStorage = {
  getAccess: () => localStorage.getItem(ACCESS_KEY),
  getRefresh: () => localStorage.getItem(REFRESH_KEY),
  getEmail: () => localStorage.getItem(EMAIL_KEY),
  setSession: (tokens: TokenPair, email: string) => {
    localStorage.setItem(ACCESS_KEY, tokens.access);
    localStorage.setItem(REFRESH_KEY, tokens.refresh);
    localStorage.setItem(EMAIL_KEY, email);
  },
  setAccess: (access: string) => {
    localStorage.setItem(ACCESS_KEY, access);
  },
  clear: () => {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(EMAIL_KEY);
  },
};

export function extractErrorMessage(data: unknown, fallback = "Request failed."): string {
  if (!data || typeof data !== "object") {
    return fallback;
  }

  const record = data as Record<string, unknown>;
  if (typeof record.detail === "string") {
    return record.detail;
  }
  if (typeof record.error === "string") {
    return record.error;
  }

  const fieldMessages: string[] = [];
  for (const [field, value] of Object.entries(record)) {
    if (Array.isArray(value) && value.length > 0) {
      fieldMessages.push(`${field}: ${String(value[0])}`);
    } else if (typeof value === "string") {
      fieldMessages.push(`${field}: ${value}`);
    }
  }

  return fieldMessages.length > 0 ? fieldMessages.join(" ") : fallback;
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refresh = tokenStorage.getRefresh();
  if (!refresh) {
    tokenStorage.clear();
    window.dispatchEvent(new Event("algostar:auth-expired"));
    return null;
  }

  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/token/refresh/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh }),
        });
        if (!res.ok) {
          tokenStorage.clear();
          window.dispatchEvent(new Event("algostar:auth-expired"));
          return null;
        }
        const data = (await res.json()) as { access: string };
        tokenStorage.setAccess(data.access);
        return data.access;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }

  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  { auth = false, retryOn401 = true } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (auth) {
    const access = tokenStorage.getAccess();
    if (access) {
      headers.set("Authorization", `Bearer ${access}`);
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && auth && retryOn401) {
    const newAccess = await refreshAccessToken();
    if (newAccess) {
      headers.set("Authorization", `Bearer ${newAccess}`);
      const retryResponse = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
      });
      if (retryResponse.status === 401) {
        tokenStorage.clear();
        window.dispatchEvent(new Event("algostar:auth-expired"));
      }
      return parseResponse<T>(retryResponse);
    }
  }

  if (response.status === 401 && auth) {
    tokenStorage.clear();
    window.dispatchEvent(new Event("algostar:auth-expired"));
  }

  return parseResponse<T>(response);
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!response.ok) {
    throw new ApiError(
      extractErrorMessage(data, `Request failed with status ${response.status}`),
      response.status,
      data,
    );
  }

  return data as T;
}

export const api = {
  health: () => request<HealthResponse>("/api/health/"),

  register: (email: string, password: string) =>
    request<RegisteredUser>("/api/accounts/register/", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    request<TokenPair>("/api/token/", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  googleLogin: (idToken: string) =>
    request<GoogleLoginResponse>("/api/accounts/google/", {
      method: "POST",
      body: JSON.stringify({ id_token: idToken }),
    }),

  getMe: () => request<UserProfile>("/api/accounts/me/", {}, { auth: true }),

  updateTheme: (theme: ThemeMode) =>
    request<UserProfile>(
      "/api/accounts/me/",
      {
        method: "PATCH",
        body: JSON.stringify({ theme }),
      },
      { auth: true },
    ),

  listProblems: (params?: {
    page?: number;
    page_size?: number;
    difficulty?: string;
    tags?: string;
    retention?: string;
    ordering?: string;
  }) => {
    const search = new URLSearchParams();
    if (params?.page) search.set("page", String(params.page));
    if (params?.page_size) search.set("page_size", String(params.page_size));
    if (params?.difficulty) search.set("difficulty", params.difficulty);
    if (params?.tags) search.set("tags", params.tags);
    if (params?.retention) search.set("retention", params.retention);
    if (params?.ordering) search.set("ordering", params.ordering);
    const qs = search.toString();
    return request<PaginatedResponse<Problem>>(
      `/api/problems/${qs ? `?${qs}` : ""}`,
      {},
      { auth: true },
    );
  },

  getRetentionSummary: () =>
    request<RetentionSummary>("/api/problems/retention-summary/", {}, { auth: true }),

  getProblem: (slug: string) =>
    request<Problem>(
      `/api/problems/${encodeURIComponent(slug)}/`,
      {},
      { auth: true },
    ),

  createSubmission: (payload: CreateSubmissionPayload) =>
    request<SubmissionDetail>(
      "/api/submissions/",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { auth: true },
    ),

  listSubmissions: (params?: {
    problem_id?: number;
    status?: string;
    page?: number;
    page_size?: number;
  }) => {
    const search = new URLSearchParams();
    if (params?.problem_id) search.set("problem_id", String(params.problem_id));
    if (params?.status) search.set("status", params.status);
    if (params?.page) search.set("page", String(params.page));
    if (params?.page_size) search.set("page_size", String(params.page_size));
    const qs = search.toString();
    return request<PaginatedResponse<SubmissionDetail>>(
      `/api/submissions/${qs ? `?${qs}` : ""}`,
      {},
      { auth: true },
    );
  },

  getSubmission: (submissionId: string) =>
    request<SubmissionDetail>(
      `/api/submissions/${encodeURIComponent(submissionId)}/`,
      {},
      { auth: true },
    ),

  listSystemDesignArticles: (params?: {
    page?: number;
    page_size?: number;
    category?: string;
    is_premium?: string;
    tags?: string;
  }) => {
    const search = new URLSearchParams();
    if (params?.page) search.set("page", String(params.page));
    if (params?.page_size) search.set("page_size", String(params.page_size));
    if (params?.category) search.set("category", params.category);
    if (params?.is_premium) search.set("is_premium", params.is_premium);
    if (params?.tags) search.set("tags", params.tags);
    const qs = search.toString();
    return request<PaginatedResponse<SystemDesignArticleSummary>>(
      `/api/system-design/${qs ? `?${qs}` : ""}`,
      {},
      { auth: true },
    );
  },

  getSystemDesignArticle: (slug: string) =>
    request<SystemDesignArticleDetail>(
      `/api/system-design/${encodeURIComponent(slug)}/`,
      {},
      { auth: true },
    ),

  getSystemDesignTree: () =>
    request<SystemDesignTreeNode[]>("/api/system-design/tree/", {}, { auth: true }),

  listAdminUsers: (search?: string) => {
    const qs = search?.trim()
      ? `?search=${encodeURIComponent(search.trim())}`
      : "";
    return request<AdminUserSummary[]>(
      `/api/accounts/admin/users/${qs}`,
      {},
      { auth: true },
    );
  },

  setAdminUserPremium: (payload: AdminSetPremiumPayload) =>
    request<AdminUserSummary>(
      "/api/accounts/admin/users/premium/",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { auth: true },
    ),
};
