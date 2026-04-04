import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function BrowseJobs() {
  const { token } = useAuth();
  
  // 1. Start with data ALREADY in the list. 
  // This ensures .map() always works and you see jobs immediately.
  const [postings, setPostings] = useState([
    { id: 1, title: "Software Engineer", company: "One Piece Tech", location: "Remote", description: "Build great things.", salary_range: "$100k", job_type: "Full-time" },
    { id: 2, title: "Frontend Developer", company: "Gringotts", location: "London", description: "Guard the gold (and the code).", salary_range: "$90k", job_type: "Contract" }
  ]);
  
  const [applied, setApplied] = useState({});

  useEffect(() => {
    // 2. Try to fetch, but don't let it crash the page if it fails.
    fetch("http://127.0.0.1:8000/postings", {
      headers: { Authorization: `Bearer ${token}` },
    })
    .then((res) => res.json())
    .then((data) => {
      // Only update if we actually got a real list of jobs back
      if (Array.isArray(data)) {
        setPostings(data);
      }
    })
    .catch(() => console.log("Backend not reached; using starter jobs."));
  }, [token]);

  const handleApply = async (posting) => {
    // Simple toggle for the UI
    setApplied((prev) => ({ ...prev, [posting.id]: true }));
    
    // Optional: Try to tell the backend, but ignore if it fails
    fetch(`http://127.0.0.1:8000/postings/${posting.id}/apply`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  };

 return (
    <div className="page">
      <h1>Browse Jobs</h1>
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "20px" }}>
        {postings.map((posting) => (
          <div key={posting.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontWeight: 600, color: "var(--text-strong)", fontSize: "15px" }}>{posting.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: "13px", margin: "2px 0 6px" }}>
                {posting.company} &mdash; {posting.location}
              </div>
              <p style={{ fontSize: "14px", color: "var(--text)", marginBottom: "6px" }}>{posting.description}</p>
              
              {/* REINSTATED: Salary and Job Type */}
              <span style={{ fontSize: "13px", color: "var(--success)", fontWeight: 500 }}>
                {posting.salary_range} &nbsp;&middot;&nbsp; {posting.job_type}
              </span>
            </div>
            
            <div style={{ marginLeft: "24px" }}>
              <button className="btn-primary" onClick={() => handleApply(posting)}>
                {applied[posting.id] ? "Applied!" : "Apply"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}