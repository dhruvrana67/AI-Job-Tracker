import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import JobCard from "./JobCard";

const API_BASE = "http://127.0.0.1:8000";

export default function JobList({
  refresh,
  query = "",
  jobsOverride = null,
  onJobsLoaded,
  onJobUpdated,
}) {
  const [jobs, setJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;

    let ignore = false;

    const fetchJobs = async () => {
      try {
        const url = new URL(`${API_BASE}/jobs`);

        if (query.trim()) {
          url.searchParams.set("q", query.trim());
        }

        const res = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!res.ok) {
          throw new Error("Failed to fetch");
        }

        const data = await res.json();
        const nextJobs = Array.isArray(data) ? data : [];

        if (!ignore) {
          setJobs(nextJobs);
          if (onJobsLoaded) {
            onJobsLoaded(nextJobs);
          }
          setIsLoading(false);
        }
      } catch (err) {
        console.error("Failed to fetch jobs:", err);

        if (!ignore) {
          setJobs([]);
          if (onJobsLoaded) {
            onJobsLoaded([]);
          }
          setIsLoading(false);
        }
      }
    };

    setIsLoading(true);
    fetchJobs();

    return () => {
      ignore = true;
    };
  }, [refresh, token, query, onJobsLoaded]);

  const visibleJobs = Array.isArray(jobsOverride) ? jobsOverride : jobs;

  if (isLoading) {
    return (
      <p style={{ color: "var(--text-muted)", textAlign: "center" }}>
        Loading your jobs...
      </p>
    );
  }

  if (visibleJobs.length === 0) {
    return (
      <p style={{ color: "var(--text-muted)" }}>
        {query
          ? `No jobs found for "${query}".`
          : "No jobs yet. Add one above or browse job postings."}
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {visibleJobs.map((job) => (
        <JobCard key={job.id} job={job} onJobUpdated={onJobUpdated} />
      ))}
    </div>
  );
}
