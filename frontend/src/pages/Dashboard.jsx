import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import JobForm from "../components/JobForm";
import JobCard from "../components/JobCard";
import { API_BASE } from "../lib/api";

function sortJobs(items, sortBy) {
  const jobs = [...items];

  const asText = (value) => (value || "").toString().toLowerCase();
  const asDate = (value) => {
    const parsed = value ? new Date(value).getTime() : 0;
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  switch (sortBy) {
    case "activity_desc":
      return jobs.sort((a, b) => asDate(b.activity_date) - asDate(a.activity_date));
    case "activity_asc":
      return jobs.sort((a, b) => asDate(a.activity_date) - asDate(b.activity_date));
    case "deadline_asc":
      return jobs.sort((a, b) => {
        const aDate = asDate(a.deadline);
        const bDate = asDate(b.deadline);
        if (!aDate && !bDate) return 0;
        if (!aDate) return 1;
        if (!bDate) return -1;
        return aDate - bDate;
      });
    case "title_asc":
      return jobs.sort((a, b) => asText(a.title).localeCompare(asText(b.title)));
    case "company_asc":
      return jobs.sort((a, b) => asText(a.company).localeCompare(asText(b.company)));
    default:
      return jobs;
  }
}

function MetricButton({ label, value, hint, onClick, active = false }) {
  return (
    <button
      type="button"
      className={`card ${active ? "dashboard-metric-card-active" : ""}`}
      onClick={onClick}
      aria-pressed={active}
      style={{
        minHeight: "110px",
        textAlign: "left",
        cursor: "pointer",
        width: "100%",
      }}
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
  const [profileName, setProfileName] = useState("");
  const [jobs, setJobs] = useState([]);
  const [metrics, setMetrics] = useState({
    stage_counts: {
      total: 0,
      saved: 0,
      applied: 0,
      interviewing: 0,
      offers: 0,
      rejected: 0,
      archived: 0,
    },
    response_tracking: {
      active_pipeline: 0,
      responded: 0,
      awaiting_response: 0,
      response_rate: 0,
    },
    velocity: {
      saved_to_applied_avg_days: 0,
      applied_to_interview_avg_days: 0,
      interview_to_offer_avg_days: 0,
      response_avg_days: 0,
      time_in_stage: {},
    },
    stage_conversion: {
      saved_to_applied: { completed: 0, total: 0, rate: 0 },
      applied_to_interview: { completed: 0, total: 0, rate: 0 },
      interview_to_offer: { completed: 0, total: 0, rate: 0 },
    },
  });

  const [filterMode, setFilterMode] = useState("");
  const [sortBy, setSortBy] = useState("activity_desc");
  const [jobView, setJobView] = useState("active");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!token) return;

    const headers = { Authorization: `Bearer ${token}` };
    const controller = new AbortController();

    const loadData = async () => {
      try {
        setLoadError("");
        const [profileRes, metricsRes, jobsRes] = await Promise.all([
          fetch(`${API_BASE}/profile`, { headers, signal: controller.signal }),
          fetch(`${API_BASE}/dashboard/metrics`, { headers, signal: controller.signal }),
          fetch(
            `${API_BASE}/jobs${jobView === "archived" ? "?archived_only=true" : ""}`,
            { headers, signal: controller.signal }
          ),
        ]);

        if (profileRes.ok) {
          const profileData = await profileRes.json();
          setProfileName(profileData?.name || "");
        }

        if (metricsRes.ok) {
          const metricsData = await metricsRes.json();
          setMetrics(metricsData);
        }

        if (jobsRes.ok) {
          const jobsData = await jobsRes.json();
          setJobs(Array.isArray(jobsData) ? jobsData : []);
        }
      } catch (error) {
        if (error.name === "AbortError") {
          return;
        }
        console.error("Failed to load dashboard data:", error);
        setLoadError("Could not refresh dashboard data. Check that the backend is running.");
      }
    };

    loadData();

    return () => {
      controller.abort();
    };
  }, [token, refresh, jobView]);

  const hasProfileName = Boolean(profileName.trim());
  const dashboardGreeting = hasProfileName ? "Welcome Back" : "Welcome";
  const dashboardTitle = hasProfileName ? `${profileName}'s Job Dashboard` : "Job Dashboard";

  const filteredJobs = useMemo(() => {
    let nextJobs = [...jobs];

    if (jobView === "archived") {
      return sortJobs(nextJobs, sortBy);
    }

    if (filterMode === "Saved") {
      nextJobs = nextJobs.filter((job) => job.stage === "Saved");
    } else if (filterMode === "Applied") {
      nextJobs = nextJobs.filter((job) => job.stage === "Applied");
    } else if (filterMode === "Interviewing") {
      nextJobs = nextJobs.filter((job) => job.stage === "Interviewing");
    } else if (filterMode === "Offer") {
      nextJobs = nextJobs.filter((job) => job.stage === "Offer");
    } else if (filterMode === "Rejected") {
      nextJobs = nextJobs.filter((job) => job.stage === "Rejected");
    } else if (filterMode === "response_rate") {
      nextJobs = nextJobs.filter(
        (job) =>
          (job.response_status || "") === "Responded" ||
          ["Interviewing", "Offer", "Rejected"].includes(job.stage || "")
      );
    }

    return sortJobs(nextJobs, sortBy);
  }, [jobs, filterMode, sortBy, jobView]);

  return (
    <div className="page">
      <section className="dashboard-hero">
        <p className="dashboard-hero-kicker">{dashboardGreeting}</p>
        <h1>{dashboardTitle}</h1>
        <p className="dashboard-hero-subtitle">
          Track applications, follow your pipeline, and keep every opportunity in one place.
        </p>
      </section>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        <MetricButton
          label="Total Jobs"
          value={metrics.stage_counts?.total ?? 0}
          hint="Saved + applied pipeline"
          onClick={() => setFilterMode("")}
          active={jobView === "active" && filterMode === ""}
        />
        <MetricButton
          label="Saved"
          value={metrics.stage_counts?.saved ?? 0}
          onClick={() => setFilterMode("Saved")}
          active={jobView === "active" && filterMode === "Saved"}
        />
        <MetricButton
          label="Applied"
          value={metrics.stage_counts?.applied ?? 0}
          onClick={() => setFilterMode("Applied")}
          active={jobView === "active" && filterMode === "Applied"}
        />
        <MetricButton
          label="Interviewing"
          value={metrics.stage_counts?.interviewing ?? 0}
          onClick={() => setFilterMode("Interviewing")}
          active={jobView === "active" && filterMode === "Interviewing"}
        />
        <MetricButton
          label="Offers"
          value={metrics.stage_counts?.offers ?? 0}
          onClick={() => setFilterMode("Offer")}
          active={jobView === "active" && filterMode === "Offer"}
        />
        <MetricButton
          label="Rejected"
          value={metrics.stage_counts?.rejected ?? 0}
          onClick={() => setFilterMode("Rejected")}
          active={jobView === "active" && filterMode === "Rejected"}
        />
        <MetricButton
          label="Archived"
          value={metrics.stage_counts?.archived ?? 0}
          hint="Hidden from active jobs"
          onClick={() => {
            setJobView("archived");
            setFilterMode("");
          }}
          active={jobView === "archived"}
        />
        <MetricButton
          label="Response Rate"
          value={`${metrics.response_tracking?.response_rate ?? 0}%`}
          hint={`${metrics.response_tracking?.responded ?? 0}/${metrics.response_tracking?.active_pipeline ?? 0} responded`}
          onClick={() => setFilterMode("response_rate")}
          active={jobView === "active" && filterMode === "response_rate"}
        />
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "16px",
          marginBottom: "24px",
        }}
      >
        <div className="card" style={{ display: "grid", gap: "12px" }}>
          <div>
            <h2 style={{ marginBottom: "6px" }}>Stage Conversion</h2>
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              How often tracked jobs move deeper into the pipeline.
            </p>
          </div>
          {[
            ["Saved to Applied", metrics.stage_conversion?.saved_to_applied],
            ["Applied to Interview", metrics.stage_conversion?.applied_to_interview],
            ["Interview to Offer", metrics.stage_conversion?.interview_to_offer],
          ].map(([label, data]) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 12px",
                borderRadius: "10px",
                background: "color-mix(in srgb, var(--bg-card) 86%, var(--accent) 14%)",
              }}
            >
              <div>
                <div style={{ fontWeight: 600, color: "var(--text-strong)" }}>{label}</div>
                <div style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                  {data?.completed ?? 0}/{data?.total ?? 0} jobs
                </div>
              </div>
              <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--text-strong)" }}>
                {data?.rate ?? 0}%
              </div>
            </div>
          ))}
        </div>

        <div className="card" style={{ display: "grid", gap: "12px" }}>
          <div>
            <h2 style={{ marginBottom: "6px" }}>Pipeline Velocity</h2>
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              Average time between key milestones across your tracked jobs.
            </p>
          </div>
          {[
            ["Saved to Applied", metrics.velocity?.saved_to_applied_avg_days],
            ["Applied to Interview", metrics.velocity?.applied_to_interview_avg_days],
            ["Interview to Offer", metrics.velocity?.interview_to_offer_avg_days],
            ["Response Time", metrics.velocity?.response_avg_days],
          ].map(([label, value]) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 12px",
                borderRadius: "10px",
                background: "color-mix(in srgb, var(--bg-card) 86%, var(--success) 14%)",
              }}
            >
              <div style={{ fontWeight: 600, color: "var(--text-strong)" }}>{label}</div>
              <div style={{ fontSize: "22px", fontWeight: 700, color: "var(--text-strong)" }}>
                {value ?? 0}d
              </div>
            </div>
          ))}
        </div>

        <div className="card" style={{ display: "grid", gap: "12px" }}>
          <div>
            <h2 style={{ marginBottom: "6px" }}>Average Time In Stage</h2>
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              A quick look at where applications are spending the most time.
            </p>
          </div>
          {Object.entries(metrics.velocity?.time_in_stage || {}).map(([stage, value]) => (
            <div
              key={stage}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 12px",
                borderBottom: "1px solid var(--border)",
              }}
            >
              <div style={{ color: "var(--text-strong)", fontWeight: 600 }}>{stage}</div>
              <div style={{ color: "var(--text-muted)" }}>{value} days</div>
            </div>
          ))}
        </div>
      </div>

      <JobForm onJobCreated={() => setRefresh((prev) => !prev)} />

      <div className="card" style={{ marginBottom: "24px" }}>
        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <label className="sr-only" htmlFor="dashboard-sort-by">
            Sort jobs
          </label>
          <select
            id="dashboard-sort-by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{ width: "220px" }}
          >
            <option value="activity_desc">Sort: Newest activity</option>
            <option value="activity_asc">Sort: Oldest activity</option>
            <option value="deadline_asc">Sort: Deadline soonest</option>
            <option value="title_asc">Sort: Title A-Z</option>
            <option value="company_asc">Sort: Company A-Z</option>
          </select>

          <button type="button" className="btn-secondary" onClick={() => setFilterMode("")}>
            Clear Filter
          </button>
          <button
            type="button"
            className={jobView === "active" ? "" : "btn-secondary"}
            onClick={() => {
              setJobView("active");
              setFilterMode("");
            }}
          >
            Active Jobs
          </button>
          <button
            type="button"
            className={jobView === "archived" ? "" : "btn-secondary"}
            onClick={() => {
              setJobView("archived");
              setFilterMode("");
            }}
          >
            Archived Jobs
          </button>
        </div>

        {jobView === "archived" ? (
          <p style={{ marginTop: "12px", color: "var(--text-muted)", fontSize: "14px" }}>
            Viewing archived jobs. Restore a job to return it to your active dashboard.
          </p>
        ) : loadError ? (
          <p role="alert" style={{ marginTop: "12px", color: "var(--danger)", fontSize: "14px" }}>
            {loadError}
          </p>
        ) : filterMode ? (
          <p style={{ marginTop: "12px", color: "var(--text-muted)", fontSize: "14px" }}>
            Filtering jobs by{" "}
            <strong>{filterMode === "response_rate" ? "response rate" : filterMode}</strong>
          </p>
        ) : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {filteredJobs.length === 0 ? (
          <p style={{ color: "var(--text-muted)" }}>
            {jobView === "archived"
              ? "No archived jobs yet."
              : "No jobs match the selected filter."}
          </p>
        ) : (
          filteredJobs.map((job) => (
            <JobCard
              key={job.id}
              job={job}
              onJobUpdated={() => setRefresh((prev) => !prev)}
            />
          ))
        )}
      </div>
    </div>
  );
}
