import { useCallback, useEffect, useMemo, useState } from "react";
import JobList from "../components/JobList";
import JobForm from "../components/JobForm";
import PageShell from "../components/PageShell";
import { useAuth } from "../context/AuthContext";

function MetricCard({ label, value, hint, active, onClick }) {
  return (
    <button
      type="button"
      className={`card dashboard-metric-card${active ? " dashboard-metric-card-active" : ""}`}
      onClick={onClick}
      style={{ minHeight: "110px" }}
    >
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
    </button>
  );
}

export default function Dashboard() {
  const { token } = useAuth();
  const [refresh, setRefresh] = useState(false);
  const [draftSearch, setDraftSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [jobsSnapshot, setJobsSnapshot] = useState([]);
  const [profileName, setProfileName] = useState("");
  const [activeMetric, setActiveMetric] = useState("all");

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchQuery(draftSearch.trim());
  };

  const handleClear = () => {
    setDraftSearch("");
    setSearchQuery("");
    setActiveMetric("all");
  };

  const handleJobsLoaded = useCallback((jobs) => {
    setJobsSnapshot(Array.isArray(jobs) ? jobs : []);
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }

    let ignore = false;

    async function loadProfileName() {
      try {
        const response = await fetch("http://127.0.0.1:8000/profile", {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!response.ok) {
          if (!ignore) {
            setProfileName("");
          }
          return;
        }

        const data = await response.json();
        if (!ignore) {
          setProfileName((data.name || "").trim());
        }
      } catch {
        if (!ignore) {
          setProfileName("");
        }
      }
    }

    loadProfileName();

    return () => {
      ignore = true;
    };
  }, [token, refresh]);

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

  const filteredJobs = useMemo(() => {
    if (activeMetric === "all") {
      return jobsSnapshot;
    }
    if (activeMetric === "responseRate") {
      return jobsSnapshot.filter(
        (job) => job.stage === "Interviewing" || job.stage === "Offer"
      );
    }
    return jobsSnapshot.filter((job) => job.stage === activeMetric);
  }, [activeMetric, jobsSnapshot]);

  return (
    <PageShell maxWidth="1100px">
      <div style={{ display: "grid", gap: "24px" }}>
        {profileName ? (
          <div style={{ textAlign: "center" }}>
            <h1 style={{ marginBottom: "0", fontSize: "52px", lineHeight: 1.1 }}>{`Welcome ${profileName}`}</h1>
          </div>
        ) : null}

        <div className="card" style={{ padding: "28px 24px", textAlign: "center" }}>
          <h1 style={{ marginBottom: "0", fontSize: "34px" }}>My Jobs</h1>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: "16px",
          }}
        >
          <MetricCard
            label="Total Jobs"
            value={metrics.total}
            hint="Saved + applied pipeline"
            active={activeMetric === "all"}
            onClick={() => setActiveMetric("all")}
          />
          <MetricCard
            label="Saved"
            value={metrics.saved}
            active={activeMetric === "Saved"}
            onClick={() => setActiveMetric("Saved")}
          />
          <MetricCard
            label="Applied"
            value={metrics.applied}
            active={activeMetric === "Applied"}
            onClick={() => setActiveMetric("Applied")}
          />
          <MetricCard
            label="Interviewing"
            value={metrics.interviewing}
            active={activeMetric === "Interviewing"}
            onClick={() => setActiveMetric("Interviewing")}
          />
          <MetricCard
            label="Offers"
            value={metrics.offers}
            active={activeMetric === "Offer"}
            onClick={() => setActiveMetric("Offer")}
          />
          <MetricCard
            label="Rejected"
            value={metrics.rejected}
            active={activeMetric === "Rejected"}
            onClick={() => setActiveMetric("Rejected")}
          />
          <MetricCard
            label="Response Rate"
            value={`${metrics.responseRate}%`}
            hint="Interviewing or offer"
            active={activeMetric === "responseRate"}
            onClick={() => setActiveMetric("responseRate")}
          />
        </div>

        <JobForm onJobCreated={() => setRefresh((prev) => !prev)} />

        <div className="card">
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

        {activeMetric !== "all" ? (
          <p style={{ color: "var(--text-muted)", fontSize: "14px", textAlign: "center" }}>
            Filtering jobs by <strong>{activeMetric === "responseRate" ? "response rate" : activeMetric}</strong>.
          </p>
        ) : null}

        <JobList
          refresh={refresh}
          query={searchQuery}
          jobsOverride={filteredJobs}
          onJobsLoaded={handleJobsLoaded}
        />
      </div>
    </PageShell>
  );
}
