import { useEffect, useMemo, useState } from "react";
import JobCard from "../components/JobCard";
import { useAuth } from "../context/AuthContext";

const API_BASE = "http://127.0.0.1:8000";

function textValue(value) {
  return (value || "").toString().toLowerCase();
}

function dateValue(value) {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isNaN(time) ? 0 : time;
}

function sortJobs(items, sortBy) {
  const sorted = [...items];

  switch (sortBy) {
    case "activity_desc":
      return sorted.sort((a, b) => dateValue(b.activity_date) - dateValue(a.activity_date));

    case "activity_asc":
      return sorted.sort((a, b) => dateValue(a.activity_date) - dateValue(b.activity_date));

    case "title_asc":
      return sorted.sort((a, b) => textValue(a.title).localeCompare(textValue(b.title)));

    case "company_asc":
      return sorted.sort((a, b) => textValue(a.company).localeCompare(textValue(b.company)));

    case "location_asc":
      return sorted.sort((a, b) => textValue(a.location).localeCompare(textValue(b.location)));

    case "stage_asc":
      return sorted.sort((a, b) => textValue(a.stage).localeCompare(textValue(b.stage)));

    default:
      return sorted;
  }
}

export default function BrowseJobs() {
  const { token } = useAuth();

  const [jobs, setJobs] = useState([]);
  const [draftSearch, setDraftSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [stageFilter, setStageFilter] = useState("all");
  const [jobView, setJobView] = useState("active");
  const [sortBy, setSortBy] = useState("activity_desc");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!token) return;

    let ignore = false;

    const fetchJobs = async () => {
      setIsLoading(true);
      setError("");

      try {
        const url = new URL(`${API_BASE}/jobs`);

        if (searchQuery.trim()) {
          url.searchParams.set("q", searchQuery.trim());
        }

        if (jobView === "archived") {
          url.searchParams.set("archived_only", "true");
        }

        const res = await fetch(url.toString(), {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const data = await res.json();

        if (!res.ok) {
          throw new Error(data.detail || "Failed to load your jobs");
        }

        if (!ignore) {
          setJobs(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Failed to fetch jobs:", err);

        if (!ignore) {
          setJobs([]);
          setError(err.message || "Error loading your jobs");
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    };

    fetchJobs();

    return () => {
      ignore = true;
    };
  }, [token, searchQuery, jobView, refreshTick]);

  const filteredJobs = useMemo(() => {
    if (stageFilter === "all") {
      return jobs;
    }

    return jobs.filter((job) => job.stage === stageFilter);
  }, [jobs, stageFilter]);

  const sortedJobs = useMemo(
    () => sortJobs(filteredJobs, sortBy),
    [filteredJobs, sortBy]
  );

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchQuery(draftSearch.trim());
  };

  const handleClear = () => {
    setDraftSearch("");
    setSearchQuery("");
    setStageFilter("all");
    setJobView("active");
    setSortBy("activity_desc");
    setError("");
  };

  const handleJobUpdated = () => {
    setRefreshTick((prev) => prev + 1);
  };

  return (
    <div className="page">
      <h1>Browse Jobs</h1>
      <p style={{ color: "var(--text-muted)", marginBottom: "20px" }}>
        Search the jobs you have added to your tracker.
      </p>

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
            placeholder="Search by title, company, location, stage, or notes"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            style={{ flex: "1 1 260px" }}
          />

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            style={{ width: "170px" }}
          >
            <option value="all">All Stages</option>
            <option value="Saved">Saved</option>
            <option value="Applied">Applied</option>
            <option value="Interviewing">Interviewing</option>
            <option value="Offer">Offer</option>
            <option value="Rejected">Rejected</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{ width: "190px" }}
          >
            <option value="activity_desc">Sort: Recently Updated</option>
            <option value="activity_asc">Sort: Oldest Updated</option>
            <option value="title_asc">Sort: Title A-Z</option>
            <option value="company_asc">Sort: Company A-Z</option>
            <option value="location_asc">Sort: Location A-Z</option>
            <option value="stage_asc">Sort: Stage A-Z</option>
          </select>

          <button type="submit">Search</button>

          <button type="button" className="btn-secondary" onClick={handleClear}>
            Clear
          </button>

          <button
            type="button"
            className={jobView === "active" ? "" : "btn-secondary"}
            onClick={() => setJobView("active")}
          >
            Active Jobs
          </button>

          <button
            type="button"
            className={jobView === "archived" ? "" : "btn-secondary"}
            onClick={() => setJobView("archived")}
          >
            Archived Jobs
          </button>
        </form>

        <div style={{ marginTop: "12px", color: "var(--text-muted)", fontSize: "14px" }}>
          {searchQuery || stageFilter !== "all" || jobView === "archived" ? (
            <>
              Showing {jobView === "archived" ? "archived" : "active"} jobs
              {searchQuery ? (
                <>
                  {" "}for <strong>{searchQuery}</strong>
                </>
              ) : null}
              {stageFilter !== "all" ? (
                <>
                  {" "}in <strong>{stageFilter}</strong>
                </>
              ) : null}
            </>
          ) : (
            <>Showing all active jobs in your tracker</>
          )}
        </div>

        {error && <p className="msg-error">{error}</p>}
      </div>

      {isLoading ? (
        <p style={{ color: "var(--text-muted)" }}>Loading your jobs...</p>
      ) : sortedJobs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>
          {searchQuery || stageFilter !== "all"
            ? "No jobs match the selected filters."
            : jobView === "archived"
              ? "No archived jobs yet."
              : "No jobs added yet."}
        </p>
      ) : (
        <>
          <p style={{ color: "var(--text-muted)", marginBottom: "16px", fontSize: "14px" }}>
            {sortedJobs.length} job{sortedJobs.length === 1 ? "" : "s"} found
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {sortedJobs.map((job) => (
              <JobCard key={job.id} job={job} onJobUpdated={handleJobUpdated} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
