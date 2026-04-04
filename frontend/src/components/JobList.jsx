import { useState, useEffect } from "react"; 
import { useAuth } from "../context/AuthContext"; 
import JobCard from "./JobCard";

export default function JobList({ refresh }) { 
  // 1. Start with an empty array
  const [jobs, setJobs] = useState([]);
  // 2. Add a loading state
  const [isLoading, setIsLoading] = useState(true);
  
  const { token } = useAuth(); 

  useEffect(() => {
    if (!token) return;

    setIsLoading(true); // Start loading

    fetch("http://127.0.0.1:8000/jobs", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch");
        return res.json();
      })
      .then((data) => {
        if (Array.isArray(data)) {
          setJobs(data);
        }
      })
      .catch((err) => console.error("Failed to fetch jobs:", err))
      .finally(() => {
        // Stop loading regardless of success or failure
        setIsLoading(false); 
      });
  }, [refresh, token]); 

  // 3. Show a brief loading message instead of mock data
  if (isLoading) {
    return <p style={{ color: "var(--text-muted)", textAlign: "center" }}>Loading your jobs...</p>;
  }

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