import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import JobCard from "./JobCard";

export default function JobList({ refresh }) {
  const [jobs, setJobs] = useState([]);
  const { token } = useAuth();

  useEffect(() => {
    fetch("http://127.0.0.1:8000/jobs", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setJobs(data))
      .catch((err) => console.error("Failed to fetch jobs:", err));
  }, [refresh, token]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {jobs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No jobs yet. Add one above or browse job postings.</p>
      ) : (
        jobs.map((job) => <JobCard key={job.id} job={job} />)
      )}
    </div>
  );
}
