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
      className={`card dashboard-metric-card ${active ? "dashboard-metric-card-active" : ""}`}
      onClick={onClick}
      aria-pressed={active}
    >
      <div className="dashboard-metric-label">{label}</div>
      <div className="dashboard-metric-value">{value}</div>
      {hint ? (
        <div className="dashboard-metric-hint">{hint}</div>
      ) : null}
    </button>
  );
}

function formatDays(value) {
  const numericValue = Number(value ?? 0);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return "0";
  }

  const rounded = Math.round(numericValue * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatDayLabel(value) {
  const displayValue = formatDays(value);
  const numericValue = Number(displayValue);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return "0 days";
  }
  return `${displayValue} day${numericValue === 1 ? "" : "s"}`;
}

export default function Dashboard() {
  const { token } = useAuth();

  const [refresh, setRefresh] = useState(false);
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
  const [showJobForm, setShowJobForm] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState({
    stageConversion: false,
    pipelineVelocity: false,
    averageTimeInStage: false,
  });

  useEffect(() => {
    if (!token) return;

    const headers = { Authorization: `Bearer ${token}` };
    const controller = new AbortController();

    const loadData = async () => {
      try {
        setLoadError("");
        const [metricsRes, jobsRes] = await Promise.all([
          fetch(`${API_BASE}/dashboard/metrics`, { headers, signal: controller.signal }),
          fetch(
            `${API_BASE}/jobs${jobView === "archived" ? "?archived_only=true" : ""}`,
            { headers, signal: controller.signal }
          ),
        ]);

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

  const dashboardTitle = "Job Dashboard";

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

  const toggleAnalyticsSection = (key) => {
    setAnalyticsOpen((current) => ({
      ...current,
      [key]: !current[key],
    }));
  };

  const visibleTimeInStageEntries = useMemo(() => {
    const entries = Object.entries(metrics.velocity?.time_in_stage || {});
    return entries.filter(([stage]) => {
      if (stage === "Offer") {
        return (metrics.stage_counts?.offers ?? 0) > 0;
      }
      if (stage === "Rejected") {
        return (metrics.stage_counts?.rejected ?? 0) > 0;
      }
      return true;
    });
  }, [metrics.velocity?.time_in_stage, metrics.stage_counts?.offers, metrics.stage_counts?.rejected]);

  return (
    <div className="page dashboard-shell">
      <section className="dashboard-hero">
        <h1>{dashboardTitle}</h1>
        <p className="dashboard-hero-subtitle">
          Track applications, follow your pipeline, and keep every opportunity in one place.
        </p>
      </section>

      <div className="dashboard-action-row">
        <button
          type="button"
          className={showJobForm ? "btn-secondary dashboard-primary-cta" : "btn-primary dashboard-primary-cta"}
          onClick={() => setShowJobForm((current) => !current)}
          aria-expanded={showJobForm}
        >
          {showJobForm ? "Hide Add Job Form" : "Add a Job"}
        </button>
      </div>

      {showJobForm ? (
        <JobForm
          onJobCreated={() => {
            setRefresh((prev) => !prev);
            setShowJobForm(false);
          }}
        />
      ) : null}

      <div className="dashboard-metrics-grid">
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

      <div className="dashboard-analytics-grid">
        <div className="card analytics-card">
          <div className="analytics-card-header">
            <div className="analytics-card-title-row">
              <h2>Stage Conversion</h2>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => toggleAnalyticsSection("stageConversion")}
                aria-expanded={analyticsOpen.stageConversion}
              >
                {analyticsOpen.stageConversion ? "Hide" : "Show"}
              </button>
            </div>
            <p className="analytics-card-subtitle">
              How often tracked jobs move deeper into the pipeline.
            </p>
          </div>
          {analyticsOpen.stageConversion ? [
            ["Saved to Applied", metrics.stage_conversion?.saved_to_applied],
            ["Applied to Interview", metrics.stage_conversion?.applied_to_interview],
            ["Interview to Offer", metrics.stage_conversion?.interview_to_offer],
          ].map(([label, data]) => (
            <div key={label} className="analytics-row analytics-row-conversion">
              <div>
                <div className="analytics-row-label">{label}</div>
                <div className="analytics-row-meta">
                  {data?.completed ?? 0}/{data?.total ?? 0} jobs
                </div>
              </div>
              <div className="analytics-row-value analytics-row-value-large">
                {data?.rate ?? 0}%
              </div>
            </div>
          )) : null}
        </div>

        <div className="card analytics-card">
          <div className="analytics-card-header">
            <div className="analytics-card-title-row">
              <h2>Pipeline Velocity</h2>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => toggleAnalyticsSection("pipelineVelocity")}
                aria-expanded={analyticsOpen.pipelineVelocity}
              >
                {analyticsOpen.pipelineVelocity ? "Hide" : "Show"}
              </button>
            </div>
            <p className="analytics-card-subtitle">
              Average time between key milestones across your tracked jobs.
            </p>
            <p className="analytics-card-subtitle">
              These numbers are averages across all active jobs, so one job may only move them a little.
            </p>
          </div>
          {analyticsOpen.pipelineVelocity ? [
            ["Saved to Applied", metrics.velocity?.saved_to_applied_avg_days],
            ["Applied to Interview", metrics.velocity?.applied_to_interview_avg_days],
            ["Interview to Offer", metrics.velocity?.interview_to_offer_avg_days],
            ["Response Time", metrics.velocity?.response_avg_days],
          ].map(([label, value]) => (
            <div key={label} className="analytics-row analytics-row-velocity">
              <div className="analytics-row-label">{label}</div>
              <div className="analytics-row-value">{formatDays(value)}d</div>
            </div>
          )) : null}
        </div>

        <div className="card analytics-card">
          <div className="analytics-card-header">
            <div className="analytics-card-title-row">
              <h2>Average Time In Stage</h2>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => toggleAnalyticsSection("averageTimeInStage")}
                aria-expanded={analyticsOpen.averageTimeInStage}
              >
                {analyticsOpen.averageTimeInStage ? "Hide" : "Show"}
              </button>
            </div>
            <p className="analytics-card-subtitle">
              A quick look at where applications are spending the most time.
            </p>
            <p className="analytics-card-subtitle">
              A stage only affects this average when the app can infer when that stage started and ended.
            </p>
          </div>
          {analyticsOpen.averageTimeInStage ? visibleTimeInStageEntries.map(([stage, value]) => (
            <div key={stage} className="analytics-stage-row">
              <div className="analytics-row-label">{stage}</div>
              <div className="analytics-row-meta">{formatDayLabel(value)}</div>
            </div>
          )) : null}
        </div>
      </div>

      <div className="card dashboard-job-controls">
        <div className="dashboard-job-controls-row">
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

      <div className="dashboard-job-list">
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
