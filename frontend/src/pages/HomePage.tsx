import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Lock,
  Search,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { DifficultyBadge } from "../components/DifficultyBadge";
import { useAuth } from "../context/AuthContext";
import type { Problem, ProblemDifficulty } from "../types/api";

const PAGE_SIZE = 20;

const DIFFICULTIES: Array<{ label: string; value: "" | ProblemDifficulty }> = [
  { label: "All", value: "" },
  { label: "Easy", value: "EASY" },
  { label: "Medium", value: "MEDIUM" },
  { label: "Hard", value: "HARD" },
];

export function HomePage() {
  const { isAuthenticated } = useAuth();

  const [problems, setProblems] = useState<Problem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrev, setHasPrev] = useState(false);
  const [page, setPage] = useState(1);

  const [difficulty, setDifficulty] = useState<"" | ProblemDifficulty>("");
  const [selectedTag, setSelectedTag] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [solvedIds, setSolvedIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProblems = useCallback(async () => {
    if (!isAuthenticated) {
      setProblems([]);
      setTotalCount(0);
      setHasNext(false);
      setHasPrev(false);
      setLoading(false);
      setError(null);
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
  }, [isAuthenticated, page, difficulty, selectedTag]);

  useEffect(() => {
    void fetchProblems();
  }, [fetchProblems]);

  useEffect(() => {
    if (!isAuthenticated) {
      setSolvedIds(new Set());
      return;
    }

    let cancelled = false;
    api
      .listSubmissions({ status: "ACCEPTED", page_size: 100 })
      .then((res) => {
        if (cancelled) return;
        setSolvedIds(new Set(res.results.map((item) => item.problem_id)));
      })
      .catch(() => {
        // Non-critical decoration; ignore errors here
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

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

  const difficultyCounts = useMemo(() => {
    return problems.reduce(
      (acc, p) => {
        acc[p.difficulty] += 1;
        return acc;
      },
      { EASY: 0, MEDIUM: 0, HARD: 0 },
    );
  }, [problems]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const handleSelectDifficulty = (value: "" | ProblemDifficulty) => {
    setDifficulty(value);
    setPage(1);
  };

  const handleToggleTag = (tag: string) => {
    setSelectedTag((prev) => (prev === tag ? "" : tag));
    setPage(1);
  };

  const handleClearFilters = () => {
    setDifficulty("");
    setSelectedTag("");
    setSearchQuery("");
    setPage(1);
  };

  const hasActiveFilters = Boolean(difficulty || selectedTag || searchQuery.trim());

  if (!isAuthenticated) {
    return (
      <main className="home-container">
        <section className="home-hero">
          <div>
            <h1 className="home-hero__title">Problem Set</h1>
            <p className="home-hero__subtitle">
              Practice algorithms, write code in Python, C++, or Java, and track your submissions.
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
              Sign in to browse problems
            </div>
            <p
              style={{
                margin: 0,
                maxWidth: 420,
                color: "var(--text-secondary)",
                fontSize: 13.5,
              }}
            >
              AlgoStar requires an account to view the problem catalog, open the coding workspace, and submit solutions.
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

  return (
    <main className="home-container">
      <section className="home-hero">
        <div>
          <h1 className="home-hero__title">Problem Set</h1>
          <p className="home-hero__subtitle">
            Practice algorithms, write code in Python, C++, or Java, and track your submissions.
          </p>
        </div>

        {!isAuthenticated && (
          <Link to="/login" className="btn btn--secondary btn--sm">
            Sign in to track &amp; submit solutions
          </Link>
        )}
      </section>

      <section className="stats-grid" aria-label="Problem summary">
        <div className="stat-card">
          <span className="stat-card__label">Matching Problems</span>
          <span className="stat-card__value">{totalCount}</span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">Solved (Accepted)</span>
          <span className="stat-card__value" style={{ color: "var(--success)" }}>
            {isAuthenticated ? solvedIds.size : "—"}
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">Easy / Medium (Page)</span>
          <span className="stat-card__value">
            <span style={{ color: "var(--easy)" }}>{difficultyCounts.EASY}</span>
            <span style={{ color: "var(--text-muted)", margin: "0 6px" }}>/</span>
            <span style={{ color: "var(--medium)" }}>{difficultyCounts.MEDIUM}</span>
          </span>
        </div>
        <div className="stat-card">
          <span className="stat-card__label">Hard (Page)</span>
          <span className="stat-card__value" style={{ color: "var(--hard)" }}>
            {difficultyCounts.HARD}
          </span>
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
              className={`pill-btn ${difficulty === item.value ? "pill-btn--active" : ""}`}
              onClick={() => handleSelectDifficulty(item.value)}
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
                className={`tag-chip ${selectedTag === tag ? "tag-chip--active" : ""}`}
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

      <section className="table-card">
        {loading ? (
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
                <th style={{ width: 56 }}>Status</th>
                <th style={{ width: 64 }}>#</th>
                <th>Title</th>
                <th>Tags</th>
                <th style={{ width: 120 }}>Difficulty</th>
                <th style={{ width: 110, textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredProblems.map((problem) => {
                const isSolved = solvedIds.has(problem.id);
                return (
                  <tr key={problem.id}>
                    <td>
                      {isSolved ? (
                        <CheckCircle2
                          size={17}
                          color="var(--success)"
                          aria-label="Solved"
                        />
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                    <td style={{ color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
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
                        Solve
                        <ArrowRight size={13} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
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
