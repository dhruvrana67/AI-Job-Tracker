import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import JobCard from "./JobCard";

const API_BASE = "http://127.0.0.1:8000";

export default function JobList({ refresh, query = "", onJobsLoaded }) {
  const [jobs, setJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;

    setIsLoading(true);

    const url = new URL(`${API_BASE}/jobs`);
    if (query.trim()) {
      url.searchParams.set("q", query.trim());
    }

    fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch");
        return res.json();
      })
      .then((data) => {
        const nextJobs = Array.isArray(data) ? data : [];
        setJobs(nextJobs);
        if (onJobsLoaded) {
          onJobsLoaded(nextJobs);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch jobs:", err);
        setJobs([]);
        if (onJobsLoaded) {
          onJobsLoaded([]);
        }
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [refresh, token, query, onJobsLoaded]);

  if (isLoading) {
    return (
      <p style={{ color: "var(--text-muted)", textAlign: "center" }}>
        Loading your jobs...
      </p>
    );
  }

  if (jobs.length === 0) {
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
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}