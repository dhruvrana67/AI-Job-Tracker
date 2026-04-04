import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function BrowseJobs() {
  const { token } = useAuth();
  const [postings, setPostings] = useState([]);
  const [applied, setApplied] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    // Reinstated: fetching from your local backend
    fetch("http://127.0.0.1:8000/postings", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setPostings(data))
      .catch(() => setError("Failed to load job postings"));
  }, [token]);

  const handleApply = async (posting) => {
    const res = await fetch(`http://127.0.0.1:8000/postings/${posting.id}/apply`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      setApplied((prev) => ({ ...prev, [posting.id]: true }));
    } else {
      const data = await res.json();
      setApplied((prev) => ({ ...prev, [posting.id]: data.detail || "Error" }));
    }
  };

  return (
    <div className="page">
      <h1>Browse Jobs</h1>
      <p style={{ color: "var(--text-muted)", marginBottom: "24px", fontSize: "14px" }}>
        Click Apply to add a posting to your job tracker.
      </p> 

      {error && <p className="msg-error">{error}</p>}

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
              ) : applied[posting.id] ? (
                <span style={{ color: "var(--warning)", fontSize: "13px" }}>{applied[posting.id]}</span>
              ) : (
                <button onClick={() => handleApply(posting)}>Apply</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}