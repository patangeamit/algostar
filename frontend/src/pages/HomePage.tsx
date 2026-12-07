import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Loader2,
  Lock,
  Search,
  X,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { DifficultyBadge } from "../components/DifficultyBadge";
import { RetentionBadge } from "../components/RetentionBadge";
import { SystemDesignCategoryBadge } from "../components/SystemDesignCategoryBadge";
import { SystemDesignTreeSidebar } from "../components/SystemDesignTreeSidebar";
import { useAuth } from "../context/AuthContext";
import type {
  Problem,
  ProblemDifficulty,
  SystemDesignArticleSummary,
  SystemDesignCategory,
} from "../types/api";
import { SYSTEM_DESIGN_CATEGORIES } from "../utils/systemDesign";
import { isDsaEnabled } from "../utils/features";

const PAGE_SIZE = 20;

type HomeTab = "problems" | "system-design";
type RetentionFilter = "" | "due" | "solved" | "unsolved";
type CategoryFilter = "" | SystemDesignCategory;
type TierFilter = "" | "false" | "true";

const DIFFICULTIES: Array<{ label: string; value: "" | ProblemDifficulty }> = [
  { label: "All", value: "" },
  { label: "Easy", value: "EASY" },
  { label: "Medium", value: "MEDIUM" },
  { label: "Hard", value: "HARD" },
];

const RETENTION_FILTERS: Array<{ label: string; value: RetentionFilter }> = [
  { label: "All", value: "" },
  { label: "Due", value: "due" },
  { label: "Solved", value: "solved" },
  { label: "Unsolved", value: "unsolved" },
];

const SD_CATEGORIES: Array<{ label: string; value: CategoryFilter }> = [
  { label: "All", value: "" },
  ...SYSTEM_DESIGN_CATEGORIES.map((item) => ({
    label: item.label,
    value: item.value,
  })),
];

const SD_TIERS: Array<{ label: string; value: TierFilter }> = [
  { label: "All", value: "" },
  { label: "Free", value: "false" },
  { label: "Pro", value: "true" },
];

export function HomePage() {
  const { isAuthenticated } = useAuth();
  const [searchParams] = useSearchParams();
  const dsaEnabled = isDsaEnabled();

  const activeTab: HomeTab =
    !dsaEnabled || searchParams.get("tab") === "system-design"
      ? "system-design"
      : "problems";

  // DSA Problems state
  const [problems, setProblems] = useState<Problem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [page, setPage] = useState(1);
  const [difficulty, setDifficulty] = useState<"" | ProblemDifficulty>("");
  const [retention, setRetention] = useState<RetentionFilter>("");
  const [selectedTag, setSelectedTag] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // System Design state
  const [articles, setArticles] = useState<SystemDesignArticleSummary[]>([]);
  const [sdTotalCount, setSdTotalCount] = useState(0);
  const [sdHasNext, setSdHasNext] = useState(false);
  const [sdHasPrev, setSdHasPrev] = useState(false);
  const [sdPage, setSdPage] = useState(1);
  const [sdCategory, setSdCategory] = useState<CategoryFilter>("");
  const [sdTier, setSdTier] = useState<TierFilter>("");
  const [sdTag, setSdTag] = useState("");
  const [sdSearch, setSdSearch] = useState("");
  const [sdLoading, setSdLoading] = useState(false);
  const [sdError, setSdError] = useState<string | null>(null);

  const fetchProblems = useCallback(async () => {
    if (!isAuthenticated || activeTab !== "problems") {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const data = await api.listProblems({
        page,
        page_size: PAGE_SIZE,
        difficulty: difficulty || undefined,
        tags: selectedTag || undefined,
        retention: retention || undefined,
      });
      setProblems(data.results);
      setTotalCount(data.count);
      setHasNext(Boolean(data.next));
      setHasPrev(Boolean(data.previous));
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Unable to reach backend API. Make sure Django is running on port 8000.";
      setError(msg);
      setProblems([]);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, activeTab, page, difficulty, selectedTag, retention]);

  const fetchArticles = useCallback(async () => {
    if (!isAuthenticated || activeTab !== "system-design") {
      setSdLoading(false);
      return;
    }

    setSdLoading(true);
    setSdError(null);
    try {
      const data = await api.listSystemDesignArticles({
        page: sdPage,
        page_size: PAGE_SIZE,
        category: sdCategory || undefined,
        is_premium: sdTier || undefined,
        tags: sdTag || undefined,
      });
      setArticles(data.results);
      setSdTotalCount(data.count);
      setSdHasNext(Boolean(data.next));
      setSdHasPrev(Boolean(data.previous));
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "Unable to load System Design articles.";
      setSdError(msg);
      setArticles([]);
    } finally {
      setSdLoading(false);
    }
  }, [isAuthenticated, activeTab, sdPage, sdCategory, sdTier, sdTag]);

  useEffect(() => {
    void fetchProblems();
  }, [fetchProblems]);

  useEffect(() => {
    void fetchArticles();
  }, [fetchArticles]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const problem of problems) {
      for (const tag of problem.tags) {
        set.add(tag);
      }
    }
    return Array.from(set).sort();
  }, [problems]);

  const filteredProblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return problems;
    return problems.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [problems, searchQuery]);

  const availableSdTags = useMemo(() => {
    const set = new Set<string>();
    for (const article of articles) {
      for (const tag of article.tags) {
        set.add(tag);
      }
    }
    return Array.from(set).sort();
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const q = sdSearch.trim().toLowerCase();
    if (!q) return articles;
    return articles.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [articles, sdSearch]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const sdTotalPages = Math.max(1, Math.ceil(sdTotalCount / PAGE_SIZE));

  const handleSelectDifficulty = (value: "" | ProblemDifficulty) => {
    setDifficulty(value);
    setPage(1);
  };

  const handleSelectRetention = (value: RetentionFilter) => {
    setRetention(value);
    setPage(1);
  };

  const handleToggleTag = (tag: string) => {
    setSelectedTag((prev) => (prev === tag ? "" : tag));
    setPage(1);
  };

  const handleClearFilters = () => {
    setDifficulty("");
    setRetention("");
    setSelectedTag("");
    setSearchQuery("");
    setPage(1);
  };

  const handleClearSdFilters = () => {
    setSdCategory("");
    setSdTier("");
    setSdTag("");
    setSdSearch("");
    setSdPage(1);
  };

  const hasActiveFilters = Boolean(
    difficulty || retention || selectedTag || searchQuery.trim(),
  );
  const hasActiveSdFilters = Boolean(
    sdCategory || sdTier || sdTag || sdSearch.trim(),
  );

  if (!isAuthenticated) {
    return (
      <main className="home-container">
        <section className="home-hero">
          <div>
            <h1 className="home-hero__title">AlgoStar Prep</h1>
            <p className="home-hero__subtitle">
              Practice algorithms with spaced retention and master real-world System Design.
            </p>
          </div>
        </section>

        <section className="table-card">
          <div className="empty-state" style={{ padding: "56px 24px", gap: 14 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: "var(--accent-soft)",
                color: "var(--accent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Lock size={20} />
            </div>
            <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)" }}>
              {dsaEnabled
                ? "Sign in to browse problems & system design"
                : "Sign in to explore System Design"}
            </div>
            <p
              style={{
                margin: 0,
                maxWidth: 440,
                color: "var(--text-secondary)",
                fontSize: 13.5,
              }}
            >
              {dsaEnabled
                ? "AlgoStar requires an account to view DSA problems, read System Design walkthroughs, and submit solutions."
                : "AlgoStar requires an account to read System Design walkthroughs and distributed systems architecture guides."}
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
              <Link to="/login" state={{ from: "/" }} className="btn btn--primary">
                Sign In
              </Link>
              <Link to="/register" state={{ from: "/" }} className="btn btn--secondary">
                Create Account
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  if (activeTab === "system-design") {
    return (
      <main className="sd-frame">
        <SystemDesignTreeSidebar />
        <div className="sd-content">
          <div className="sd-content__catalog">
            <section className="home-hero">
              <div>
                <h1 className="home-hero__title">System Design</h1>
                <p className="home-hero__subtitle">
                  Explore end-to-end architecture walkthroughs and foundational distributed systems topics.
                </p>
              </div>
            </section>

            <section className="filter-bar" aria-label="Filter system design">
              <div className="search-input-wrap">
                <Search size={15} className="search-input-wrap__icon" />
                <input
                  type="search"
                  className="input input--with-icon"
                  placeholder="Search walkthroughs, topics, or tags..."
                  value={sdSearch}
                  onChange={(e) => setSdSearch(e.target.value)}
                  aria-label="Search system design"
                />
              </div>

              <div className="difficulty-pills" role="group" aria-label="Category filter">
                {SD_CATEGORIES.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className={`pill-btn ${
                      sdCategory === item.value ? "pill-btn--active" : ""
                    }`}
                    onClick={() => {
                      setSdCategory(item.value);
                      setSdPage(1);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="difficulty-pills" role="group" aria-label="Access filter">
                {SD_TIERS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    className={`pill-btn ${
                      sdTier === item.value ? "pill-btn--active" : ""
                    }`}
                    onClick={() => {
                      setSdTier(item.value);
                      setSdPage(1);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {hasActiveSdFilters && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={handleClearSdFilters}
                >
                  <X size={14} />
                  Reset
                </button>
              )}

              {(availableSdTags.length > 0 || sdTag) && (
                <div className="tags-row" style={{ flexBasis: "100%" }}>
                  {sdTag && !availableSdTags.includes(sdTag) && (
                    <button
                      type="button"
                      className="tag-chip tag-chip--active"
                      onClick={() => {
                        setSdTag("");
                        setSdPage(1);
                      }}
                    >
                      #{sdTag}
                    </button>
                  )}
                  {availableSdTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={`tag-chip ${sdTag === tag ? "tag-chip--active" : ""}`}
                      onClick={() => {
                        setSdTag((prev) => (prev === tag ? "" : tag));
                        setSdPage(1);
                      }}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </section>

            {sdError && (
              <div className="alert alert--danger" role="alert">
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ flex: 1 }}>{sdError}</div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => void fetchArticles()}
                >
                  Retry
                </button>
              </div>
            )}

            {sdLoading && articles.length === 0 ? (
              <section className="table-card">
                <div className="empty-state">
                  <Loader2 size={24} className="spin" />
                  <span>Loading system design articles...</span>
                </div>
              </section>
            ) : filteredArticles.length === 0 ? (
              <section className="table-card">
                <div className="empty-state">
                  <span>No system design articles match the current filters.</span>
                  {hasActiveSdFilters && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={handleClearSdFilters}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <>
                <section className={`sd-grid ${sdLoading ? "is-refreshing" : ""}`}>
                  {filteredArticles.map((article) => (
                    <article key={article.id} className="sd-card">
                      <div className="sd-card__top">
                        <SystemDesignCategoryBadge category={article.category} />

                        {article.is_locked ? (
                          <span className="badge badge--warning">
                            <Lock size={12} />
                            Pro
                          </span>
                        ) : article.is_premium ? (
                          <span className="badge badge--warning">
                            <Crown size={12} />
                            Pro · Unlocked
                          </span>
                        ) : (
                          <span className="badge badge--success">Free</span>
                        )}
                      </div>

                      <h2 className="sd-card__title">
                        <Link
                          to={`/system-design/${article.slug}`}
                          className="problem-title-link"
                        >
                          {article.title}
                        </Link>
                      </h2>

                      <p className="sd-card__summary">{article.summary}</p>

                      <div className="tags-row">
                        {article.tags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            className={`tag-chip ${
                              sdTag === tag ? "tag-chip--active" : ""
                            }`}
                            onClick={() => {
                              setSdTag((prev) => (prev === tag ? "" : tag));
                              setSdPage(1);
                            }}
                          >
                            {tag}
                          </button>
                        ))}
                      </div>

                      <div className="sd-card__footer">
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            color: "var(--text-muted)",
                            fontSize: 12,
                          }}
                        >
                          <Clock size={13} />
                          {article.estimated_read_minutes} min read
                        </span>

                        <Link
                          to={`/system-design/${article.slug}`}
                          className="btn btn--secondary btn--sm"
                        >
                          {article.is_locked ? "Preview" : "Read"}
                          <ArrowRight size={13} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </section>

                {sdTotalCount > PAGE_SIZE && (
                  <section className="table-card">
                    <div className="pagination-bar" style={{ borderTop: "none" }}>
                      <span>
                        Page {sdPage} of {sdTotalPages} ({sdTotalCount} total)
                      </span>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={!sdHasPrev}
                          onClick={() => setSdPage((p) => Math.max(1, p - 1))}
                        >
                          <ChevronLeft size={14} />
                          Previous
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={!sdHasNext}
                          onClick={() => setSdPage((p) => p + 1)}
                        >
                          Next
                          <ChevronRight size={14} />
                        </button>
                      </div>
                    </div>
                  </section>
                )}
              </>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="home-container">
      <section className="home-hero">
        <div>
          <h1 className="home-hero__title">Problem Set</h1>
          <p className="home-hero__subtitle">
            Practice algorithms, keep solved problems fresh, and re-solve due problems on time.
          </p>
        </div>
      </section>

      <section className="filter-bar" aria-label="Filter problems">
        <div className="search-input-wrap">
          <Search size={15} className="search-input-wrap__icon" />
          <input
            type="search"
            className="input input--with-icon"
            placeholder="Search by title, slug, or tag..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search problems"
          />
        </div>

        <div className="difficulty-pills" role="group" aria-label="Difficulty filter">
          {DIFFICULTIES.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`pill-btn ${
                difficulty === item.value ? "pill-btn--active" : ""
              }`}
              onClick={() => handleSelectDifficulty(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="difficulty-pills" role="group" aria-label="Retention filter">
          {RETENTION_FILTERS.map((item) => (
            <button
              key={item.label}
              type="button"
              className={`pill-btn ${
                retention === item.value ? "pill-btn--active" : ""
              }`}
              onClick={() => handleSelectRetention(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={handleClearFilters}
          >
            <X size={14} />
            Reset
          </button>
        )}

        {(availableTags.length > 0 || selectedTag) && (
          <div className="tags-row" style={{ flexBasis: "100%" }}>
            {selectedTag && !availableTags.includes(selectedTag) && (
              <button
                type="button"
                className="tag-chip tag-chip--active"
                onClick={() => handleToggleTag(selectedTag)}
              >
                #{selectedTag}
              </button>
            )}
            {availableTags.map((tag) => (
              <button
                key={tag}
                type="button"
                className={`tag-chip ${
                  selectedTag === tag ? "tag-chip--active" : ""
                }`}
                onClick={() => handleToggleTag(tag)}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className="alert alert--danger" role="alert">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ flex: 1 }}>{error}</div>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => void fetchProblems()}
          >
            Retry
          </button>
        </div>
      )}

      <section className={`table-card ${loading ? "is-refreshing" : ""}`}>
        {loading && problems.length === 0 ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading problems...</span>
          </div>
        ) : filteredProblems.length === 0 ? (
          <div className="empty-state">
            <span>No problems match the current filters.</span>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={handleClearFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <table className="problems-table">
            <thead>
              <tr>
                <th style={{ width: 120 }}>Status</th>
                <th style={{ width: 64 }}>#</th>
                <th>Title</th>
                <th>Tags</th>
                <th style={{ width: 120 }}>Difficulty</th>
                <th style={{ width: 110, textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredProblems.map((problem) => (
                <tr key={problem.id}>
                  <td>
                    <RetentionBadge retention={problem.retention} compact />
                  </td>
                  <td
                    style={{
                      color: "var(--text-muted)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {problem.id}
                  </td>
                  <td>
                    <Link
                      to={`/problems/${problem.slug}`}
                      className="problem-title-link"
                    >
                      {problem.title}
                    </Link>
                  </td>
                  <td>
                    <div className="tags-row">
                      {problem.tags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          className={`tag-chip ${
                            selectedTag === tag ? "tag-chip--active" : ""
                          }`}
                          onClick={() => handleToggleTag(tag)}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <DifficultyBadge difficulty={problem.difficulty} />
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <Link
                      to={`/problems/${problem.slug}`}
                      className="btn btn--secondary btn--sm"
                    >
                      {problem.retention?.status === "DUE" ? "Revise" : "Solve"}
                      <ArrowRight size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {!loading && totalCount > 0 && (
          <div className="pagination-bar">
            <span>
              Page {page} of {totalPages} ({totalCount} total)
            </span>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={!hasPrev}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={14} />
                Previous
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
