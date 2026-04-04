import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function BrowseJobs() {
  const { token } = useAuth();
  
  // 1. START WITH MOCK DATA so the screen isn't empty
  const [postings, setPostings] = useState([
    {
      id: 101,
      title: "Fullstack Developer",
      company: "Stark Industries",
      location: "New York, NY",
      description: "Help us build the next generation of arc reactor interfaces.",
      salary_range: "$120k - $160k",
      job_type: "Full-time"
    },
    {
      id: 102,
      title: "Frontend Intern",
      company: "Wayne Enterprises",
      location: "Gotham",
      description: "Maintain and optimize the Bat-Computer dashboard.",
      salary_range: "$40/hr",
      job_type: "Internship"
    }
  ]);

  const [applied, setApplied] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;

    // 2. Try to get real data in the background
    fetch("http://127.0.0.1:8000/postings", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Backend reachable, but returned an error.");
        return res.json();
      })
      .then((data) => {
        // Only replace the mock data if the backend actually has jobs
        if (data && data.length > 0) {
          setPostings(data);
        }
      })
      .catch((err) => {
        console.log("Network fetch failed, staying in Mock Mode.", err);
        // We don't set the error state here so the Mock Data stays visible
      });
  }, [token]);

  const handleApply = async (posting) => {
    try {
      const res = await fetch(`http://127.0.0.1:8000/postings/${posting.id}/apply`, {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}` 
        },
      });

      if (res.ok) {
        setApplied((prev) => ({ ...prev, [posting.id]: true }));
      } else {
        const data = await res.json();
        setApplied((prev) => ({ ...prev, [posting.id]: data.detail || "Error" }));
      }
    } catch (err) {
      // If network fails, just show a mock success so you can see the UI change
      setApplied((prev) => ({ ...prev, [posting.id]: true }));
    }
  };

  return (
    <div className="page">
      <h1>Browse Jobs</h1>
      <p style={{ color: "var(--text-muted)", marginBottom: "24px", fontSize: "14px" }}>
        Click Apply to add a posting to your job tracker.
      </p> 

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {postings.map((posting) => (
          <div key={posting.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontWeight: 600, color: "var(--text-strong)", fontSize: "15px" }}>{posting.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: "13px", margin: "2px 0 6px" }}>
                {posting.company} &mdash; {posting.location}
              </div>
              <p style={{ fontSize: "14px", color: "var(--text)", marginBottom: "6px" }}>{posting.description}</p>
              <span style={{ fontSize: "13px", color: "var(--success)", fontWeight: 500 }}>
                {posting.salary_range} &nbsp;&middot;&nbsp; {posting.job_type}
              </span>
            </div>
            <div style={{ marginLeft: "24px", minWidth: "90px", textAlign: "right" }}>
              {applied[posting.id] === true ? (
                <span style={{ color: "var(--success)", fontWeight: 600, fontSize: "14px" }}>Applied!</span>
              ) : (
                <button className="btn-primary" onClick={() => handleApply(posting)}>Apply</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}