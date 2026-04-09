import { useCallback, useMemo, useState } from "react";
import JobList from "../components/JobList";
import JobForm from "../components/JobForm";

const STAGES = ["Saved", "Applied", "Interviewing", "Offer", "Rejected"];

const STAGE_COLORS = {
  Saved:        "#64748b",
  Applied:      "#3b82f6",
  Interviewing: "#d97706",
  Offer:        "#16a34a",
  Rejected:     "#dc2626",
};

function MetricCard({ label, value, hint }) {
  return (
    <div className="card" style={{ minHeight: "110px" }}>
      <div style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "10px" }}>{label}</div>
      <div style={{ fontSize: "28px", fontWeight: 700, color: "var(--text-strong)" }}>{value}</div>
      {hint && <div style={{ color: "var(--text-muted)", fontSize: "13px", marginTop: "8px" }}>{hint}</div>}
    </div>
  );
}

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [jobsSnapshot, setJobsSnapshot] = useState([]);
  const [filterStage, setFilterStage] = useState("");
  const [filterLocation, setFilterLocation] = useState("");
  const [filterDeadline, setFilterDeadline] = useState("");
  const [sortBy, setSortBy] = useState("activity_desc");

  const handleJobsLoaded = useCallback((jobs) => {
    setJobsSnapshot(Array.isArray(jobs) ? jobs : []);
  }, []);

  const metrics = useMemo(() => {
    const total = jobsSnapshot.length;
    const saved        = jobsSnapshot.filter((j) => j.stage === "Saved").length;
    const applied      = jobsSnapshot.filter((j) => j.stage === "Applied").length;
    const interviewing = jobsSnapshot.filter((j) => j.stage === "Interviewing").length;
    const offers       = jobsSnapshot.filter((j) => j.stage === "Offer").length;
    const rejected     = jobsSnapshot.filter((j) => j.stage === "Rejected").length;
    const responseRate = total > 0 ? Math.round(((interviewing + offers) / total) * 100) : 0;
    return { total, saved, applied, interviewing, offers, rejected, responseRate };
  }, [jobsSnapshot]);

  const uniqueLocations = useMemo(
    () => [...new Set(jobsSnapshot.map((j) => j.location).filter(Boolean))].sort(),
    [jobsSnapshot]
  );

  const hasActiveFilters = searchQuery || filterStage || filterLocation || filterDeadline;

  const handleClearAll = () => {
    setSearchQuery("");
    setFilterStage("");
    setFilterLocation("");
    setFilterDeadline("");
  };

  return (
    <div className="page">
      <h1>My Jobs</h1>

      {/* Metrics */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
        gap: "16px",
        marginBottom: "24px",
      }}>
        <MetricCard label="Total Jobs"     value={metrics.total}                          hint="Saved + applied pipeline" />
        <MetricCard label="Saved"          value={metrics.saved} />
        <MetricCard label="Applied"        value={metrics.applied} />
        <MetricCard label="Interviewing"   value={metrics.interviewing} />
        <MetricCard label="Offers"         value={metrics.offers} />
        <MetricCard label="Rejected"       value={metrics.rejected} />
        <MetricCard label="Response Rate"  value={`${metrics.responseRate}%`}             hint="Interviewing or offer" />
      </div>

      <JobForm onJobCreated={() => setRefresh((prev) => !prev)} />

      {/* Search + Filter + Sort panel */}
      <div className="card" style={{ marginBottom: "24px" }}>

        {/* Search — live, immediate results */}
        <div style={{ display: "flex", gap: "8px", alignItems: "center", marginBottom: "14px" }}>
          <input
            type="text"
            placeholder="Search by title, company, location, or notes…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ flex: 1 }}
          />
          {hasActiveFilters && (
            <button type="button" className="btn-secondary" onClick={handleClearAll}
              style={{ whiteSpace: "nowrap", flexShrink: 0 }}>
              Clear all
            </button>
          )}
        </div>

        {/* Stage filter pills */}
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "12px" }}>
          <button
            type="button"
            className={filterStage === "" ? "" : "btn-secondary"}
            style={{ padding: "4px 12px", fontSize: "13px" }}
            onClick={() => setFilterStage("")}
          >
            All stages
          </button>
          {STAGES.map((stage) => (
            <button
              key={stage}
              type="button"
              style={{
                padding: "4px 12px",
                fontSize: "13px",
                ...(filterStage === stage
                  ? { background: STAGE_COLORS[stage], color: "#fff", border: "none" }
                  : {}),
              }}
              className={filterStage === stage ? "" : "btn-secondary"}
              onClick={() => setFilterStage(filterStage === stage ? "" : stage)}
            >
              {stage}
            </button>
          ))}
        </div>

        {/* Location / Deadline / Sort row */}
        <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "13px", color: "var(--text-muted)", whiteSpace: "nowrap" }}>Location:</span>
            <select
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
              style={{ width: "auto", fontSize: "13px", padding: "4px 8px" }}
            >
              <option value="">All</option>
              {uniqueLocations.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "13px", color: "var(--text-muted)", whiteSpace: "nowrap" }}>Deadline:</span>
            <select
              value={filterDeadline}
              onChange={(e) => setFilterDeadline(e.target.value)}
              style={{ width: "auto", fontSize: "13px", padding: "4px 8px" }}
            >
              <option value="">Any</option>
              <option value="has">Has deadline</option>
              <option value="none">No deadline</option>
              <option value="overdue">Overdue</option>
              <option value="soon">Due this week</option>
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginLeft: "auto" }}>
            <span style={{ fontSize: "13px", color: "var(--text-muted)", whiteSpace: "nowrap" }}>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{ width: "auto", fontSize: "13px", padding: "4px 8px" }}
            >
              <option value="activity_desc">Last Activity ↓</option>
              <option value="activity_asc">Last Activity ↑</option>
              <option value="deadline">Deadline (soonest)</option>
              <option value="company">Company A–Z</option>
              <option value="created">Date Added ↓</option>
            </select>
          </div>
        </div>

      </div>

      <JobList
        refresh={refresh}
        searchQuery={searchQuery}
        filterStage={filterStage}
        filterLocation={filterLocation}
        filterDeadline={filterDeadline}
        sortBy={sortBy}
        onJobsLoaded={handleJobsLoaded}
      />
    </div>
  );
}
