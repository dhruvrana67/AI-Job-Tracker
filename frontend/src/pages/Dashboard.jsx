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
  const [metrics, setMetrics] = useState({
    total: 0,
    saved: 0,
    applied: 0,
    interviewing: 0,
    offers: 0,
    rejected: 0,
    responseRate: 0,
    responded: 0,
    awaitingResponse: 0,
    activePipeline: 0,
  });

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

    async function loadDashboardData() {
      try {
        const [profileResponse, metricsResponse] = await Promise.all([
          fetch("http://127.0.0.1:8000/profile", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("http://127.0.0.1:8000/dashboard/metrics", {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        if (!ignore) {
          if (profileResponse.ok) {
            const profileData = await profileResponse.json();
            setProfileName((profileData.name || "").trim());
          } else {
            setProfileName("");
          }

          if (metricsResponse.ok) {
            const metricsData = await metricsResponse.json();
            setMetrics({
              total: metricsData.stage_counts?.total || 0,
              saved: metricsData.stage_counts?.saved || 0,
              applied: metricsData.stage_counts?.applied || 0,
              interviewing: metricsData.stage_counts?.interviewing || 0,
              offers: metricsData.stage_counts?.offers || 0,
              rejected: metricsData.stage_counts?.rejected || 0,
              responseRate: metricsData.response_tracking?.response_rate || 0,
              responded: metricsData.response_tracking?.responded || 0,
              awaitingResponse: metricsData.response_tracking?.awaiting_response || 0,
              activePipeline: metricsData.response_tracking?.active_pipeline || 0,
            });
          }
        }
      } catch {
        if (!ignore) {
          setProfileName("");
        }
      }
    }

    loadDashboardData();

    return () => {
      ignore = true;
    };
  }, [token, refresh]);

  const filteredJobs = useMemo(() => {
    if (activeMetric === "all") {
      return jobsSnapshot;
    }
    if (activeMetric === "responseRate") {
      return jobsSnapshot.filter(
        (job) =>
          job.response_status === "Responded"
          || job.stage === "Interviewing"
          || job.stage === "Offer"
          || job.stage === "Rejected"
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
            hint={`${metrics.responded}/${metrics.activePipeline} responded`}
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
          onJobUpdated={() => setRefresh((prev) => !prev)}
        />
      </div>
    </PageShell>
  );
}
