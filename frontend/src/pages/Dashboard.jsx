import { useCallback, useMemo, useState } from "react";
import JobList from "../components/JobList";
import JobForm from "../components/JobForm";

function MetricCard({ label, value, hint }) {
  return (
    <div className="card" style={{ minHeight: "110px" }}>
      <div style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "10px" }}>
        {label}
      </div>
      <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--text-strong)" }}>
        {value}
      </div>
      {hint ? (
        <div style={{ color: "var(--text-muted)", fontSize: "13px", marginTop: "8px" }}>
          {hint}
        </div>
      ) : null}
    </div>
  );
}

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);
  const [draftSearch, setDraftSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [jobsSnapshot, setJobsSnapshot] = useState([]);

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchQuery(draftSearch.trim());
  };

  const handleClear = () => {
    setDraftSearch("");
    setSearchQuery("");
  };

  const handleJobsLoaded = useCallback((jobs) => {
    setJobsSnapshot(Array.isArray(jobs) ? jobs : []);
  }, []);

  const metrics = useMemo(() => {
    const total = jobsSnapshot.length;
    const saved = jobsSnapshot.filter((job) => job.stage === "Saved").length;
    const applied = jobsSnapshot.filter((job) => job.stage === "Applied").length;
    const interviewing = jobsSnapshot.filter((job) => job.stage === "Interviewing").length;
    const offers = jobsSnapshot.filter((job) => job.stage === "Offer").length;
    const rejected = jobsSnapshot.filter((job) => job.stage === "Rejected").length;

    const responseRate = total > 0 ? Math.round(((interviewing + offers) / total) * 100) : 0;

    return { total, saved, applied, interviewing, offers, rejected, responseRate };
  }, [jobsSnapshot]);

  return (
    <div className="page">
      <h1>My Jobs</h1>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        <MetricCard label="Total Jobs" value={metrics.total} hint="Saved + applied pipeline" />
        <MetricCard label="Saved" value={metrics.saved} />
        <MetricCard label="Applied" value={metrics.applied} />
        <MetricCard label="Interviewing" value={metrics.interviewing} />
        <MetricCard label="Offers" value={metrics.offers} />
        <MetricCard label="Rejected" value={metrics.rejected} />
        <MetricCard label="Response Rate" value={`${metrics.responseRate}%`} hint="Interviewing or offer" />
      </div>

      <JobForm onJobCreated={() => setRefresh((prev) => !prev)} />

      <div className="card" style={{ marginBottom: "24px" }}>
        <form
          onSubmit={handleSearch}
          style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}
        >
          <input
            type="text"
            placeholder="Search saved jobs by title, company, location, stage, or notes"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            style={{ flex: "1 1 280px" }}
          />
          <button type="submit">Search</button>
          <button type="button" className="btn-secondary" onClick={handleClear}>
            Clear
          </button>
        </form>

        {searchQuery && (
          <p style={{ marginTop: "12px", color: "var(--text-muted)", fontSize: "14px" }}>
            Showing results for <strong>{searchQuery}</strong>
          </p>
        )}
      </div>

      <JobList refresh={refresh} query={searchQuery} onJobsLoaded={handleJobsLoaded} />
    </div>
  );
}