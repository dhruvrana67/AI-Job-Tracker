import { useState /*, useEffect */ } from "react"; // Commented out unused useEffect
// import { useAuth } from "../context/AuthContext"; // Commented out unused import
import JobCard from "./JobCard";

export default function JobList(/* { refresh } */) { // Commented out unused refresh prop
  // 1. Initialize with a MOCK ARRAY so .map() never fails
  // Commented out setJobs as it's not used in mock mode
  const [jobs /*, setJobs */] = useState([
    { id: 1, title: "Software Engineer", company: "One Piece Tech", stage: "Interviewing", activity_date: "2024-04-03" },
    { id: 2, title: "Frontend Developer", company: "Gringotts", stage: "Applied", activity_date: "2024-04-01" },
    { id: 3, title: "Fullstack Intern", company: "Stark Industries", stage: "Offer", activity_date: "2024-03-28" }
  ]);
  
  // const { token } = useAuth(); // Commented out unused token

  // 2. DISABLE THE FETCH logic to avoid the 401 error
  /*
  useEffect(() => {
    fetch("http://127.0.0.1:8000/jobs", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch");
        return res.json();
      })
      .then((data) => setJobs(data))
      .catch((err) => console.error("Failed to fetch jobs:", err));
  }, [refresh, token]);
  */

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <h1>My Jobs <span style={{ fontSize: '0.5em', color: 'orange' }}>(MOCK MODE)</span></h1>
      {jobs.length === 0 ? (
        <p style={{ color: "var(--text-muted)" }}>No jobs yet. Add one above or browse job postings.</p>
      ) : (
        jobs.map((job) => <JobCard key={job.id} job={job} />)
      )}
    </div>
  );
}