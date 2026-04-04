import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import JobCard from "./JobCard";

export default function JobList({ refresh }) {
  const { token } = useAuth();
  
  // 1. Keep the Mock Data as the starting point so the screen isn't empty
  const [jobs, setJobs] = useState([
    { id: 1, title: "Software Engineer", company: "One Piece Tech" },
    { id: 2, title: "Frontend Developer", company: "Gringotts" },
    { id: 3, title: "Fullstack Intern", company: "Stark Industries" }
  ]);

  const [error, setError] = useState("");

  // 2. REINSTATED: Fetch the real list from your database
  useEffect(() => {
    if (!token) return;

    fetch("http://127.0.0.1:8000/jobs", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch jobs from database.");
        return res.json();
      })
      .then((data) => {
        // Only replace the mock list if the database actually has jobs
        if (Array.isArray(data) && data.length > 0) {
          setJobs(data);
        }
      })
      .catch((err) => {
        console.log("Database fetch failed, showing mock tracker.", err);
        // We don't set the error state here so the Mock Tracker stays visible
      });
  }, [token, refresh]); // Refreshes when you apply for a new job

  return (
    <div className="job-list" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
      
      {jobs.length === 0 && !error && (
        <p style={{ color: "var(--text-muted)", textAlign: "center" }}>No jobs tracked yet. Go to Browse Jobs to add some!</p>
      )}
    </div>
  );
}