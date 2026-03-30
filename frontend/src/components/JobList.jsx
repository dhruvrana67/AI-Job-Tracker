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
    <div>
      {jobs.length === 0 ? (
        <p style={{ opacity: 0.6 }}>No jobs yet.</p>
      ) : (
        jobs.map((job) => <JobCard key={job.id} job={job} />)
      )}
    </div>
  );
}
