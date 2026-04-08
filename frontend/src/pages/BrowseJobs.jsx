import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import PageShell from "../components/PageShell";

// Local backend base URL
const API_BASE = "http://127.0.0.1:8000";

export default function BrowseJobs() {
  const { token } = useAuth();

  // The jobs currently shown on the page
  const [postings, setPostings] = useState([]);

  // Tracks which Apply buttons were clicked
  const [applied, setApplied] = useState({});

  // What the user is typing in the search box
  const [draftSearch, setDraftSearch] = useState("");

  // The actual search term sent to the backend
  const [searchQuery, setSearchQuery] = useState("");

  // Source filter: all | internships | new_grad
  const [sourceFilter, setSourceFilter] = useState("all");

  // Loading / error states
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  // Used to force a reload after syncing the feed
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!token) return;

    const fetchPostings = async () => {
      setIsLoading(true);
      setError("");

      try {
        const url = new URL(`${API_BASE}/postings`);

        if (searchQuery.trim()) {
          url.searchParams.set("q", searchQuery.trim());
        }

        if (sourceFilter !== "all") {
          url.searchParams.set("source", sourceFilter);
        }

        const res = await fetch(url.toString(), {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.detail || "Failed to load job postings");
        }

        setPostings(Array.isArray(data) ? data : []);
        console.log("Loaded postings:", Array.isArray(data) ? data.length : 0);
      } catch (err) {
        console.error("Failed to fetch postings:", err);
        setPostings([]);
        setError(err.message || "Error loading job postings");
      } finally {
        setIsLoading(false);
      }
    };

    fetchPostings();
  }, [token, searchQuery, sourceFilter, refreshTick]);

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchQuery(draftSearch.trim());
  };

  const handleClear = () => {
    setDraftSearch("");
    setSearchQuery("");
    setSourceFilter("all");
    setError("");
  };

  const handleRefreshFeed = async () => {
    if (!token) return;

    try {
      setError("");

      const res = await fetch(`${API_BASE}/postings/sync`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.detail || "Failed to refresh postings feed");
      }

      setRefreshTick((prev) => prev + 1);
    } catch (err) {
      console.error("Failed to refresh postings feed:", err);
      setError(err.message || "Error refreshing postings feed");
    }
  };

  const handleApply = async (posting) => {
    setApplied((prev) => ({ ...prev, [posting.id]: true }));

    if (posting.apply_url) {
      window.open(posting.apply_url, "_blank", "noopener,noreferrer");
    } else {
      setError("This posting does not have an external application link.");
    }

    try {
      const res = await fetch(
        `${API_BASE}/postings/${encodeURIComponent(posting.id)}/apply`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.detail || "Failed to save application");
      }
    } catch (err) {
      console.warn("Network error while saving application:", err);
      setError(err.message || "Error saving application to your tracker");
    }
  };

  return (
    <PageShell
      title="Browse Jobs"
      subtitle="Discover internships and new-grad opportunities and add them to your tracker."
    >
      <div className="card" style={{ marginBottom: "20px" }}>
        <form
          onSubmit={handleSearch}
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <input
            type="text"
            placeholder="Search by title, company, location, description, or category"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            style={{ flex: "1 1 260px" }}
          />

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            style={{ width: "180px" }}
          >
            <option value="all">All</option>
            <option value="internships">Internships</option>
            <option value="new_grad">New Grad</option>
          </select>

          <button type="submit">Search</button>

          <button
            type="button"
            className="btn-secondary"
            onClick={handleClear}
          >
            Clear
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={handleRefreshFeed}
          >
            Refresh Feed
          </button>
        </form>

        <div style={{ marginTop: "12px", color: "var(--text-muted)", fontSize: "14px" }}>
          {searchQuery || sourceFilter !== "all" ? (
            <>
              Showing results
              {searchQuery ? (
                <>
                  {" "}for <strong>{searchQuery}</strong>
                </>
              ) : null}
              {sourceFilter !== "all" ? (
                <>
                  {" "}in{" "}
                  <strong>
                    {sourceFilter === "new_grad" ? "New Grad" : "Internships"}
                  </strong>
                </>
              ) : null}
            </>
          ) : (
            <>Showing all available postings</>
          )}
        </div>

        {error && <p className="msg-error">{error}</p>}
      </div>

      {isLoading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading job feed...</p>
      ) : postings.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>
          No job postings found.
        </p>
      ) : (
        <>
          <p style={{ color: "var(--text-muted)", marginBottom: "16px", fontSize: "14px" }}>
            {postings.length} posting{postings.length === 1 ? "" : "s"} found
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            {postings.map((posting) => (
              <div
                key={posting.id}
                className="card"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  padding: "20px",
                }}
              >
                <div style={{ flex: 1 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      color: "var(--text-strong)",
                      fontSize: "16px",
                    }}
                  >
                    {posting.title}
                  </div>

                  <div
                    style={{
                      color: "var(--text-muted)",
                      fontSize: "14px",
                      margin: "4px 0 8px",
                    }}
                  >
                    {posting.company} &mdash; {posting.location || "Location not listed"}
                  </div>

                  <p
                    style={{
                      fontSize: "14px",
                      color: "var(--text)",
                      marginBottom: "10px",
                      lineHeight: "1.4",
                    }}
                  >
                    {posting.description || "No description available."}
                  </p>

                  <span
                    style={{
                      fontSize: "13px",
                      color: "var(--success)",
                      fontWeight: 500,
                      backgroundColor: "rgba(76, 175, 80, 0.1)",
                      padding: "4px 8px",
                      borderRadius: "4px",
                      display: "inline-block",
                    }}
                  >
                    {posting.salary_range || "Salary not listed"} &nbsp;&middot;&nbsp;{" "}
                    {posting.job_type || "Type not listed"}
                  </span>

                  <div
                    style={{
                      color: "var(--text-muted)",
                      fontSize: "13px",
                      marginTop: "8px",
                    }}
                  >
                    {posting.source_label || "External Source"}
                    {posting.category ? ` • ${posting.category}` : ""}
                  </div>
                </div>

                <div style={{ marginLeft: "20px" }}>
                  <button
                    className={applied[posting.id] ? "btn-secondary" : ""}
                    onClick={() => handleApply(posting)}
                    disabled={applied[posting.id]}
                    style={{ minWidth: "110px" }}
                  >
                    {applied[posting.id] ? "Applied ✔" : "Apply"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </PageShell>
  );
}