import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function BrowseJobs() {
  const { token } = useAuth();
  const [postings, setPostings] = useState([]);
  const [applied, setApplied] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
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
    <div style={{ padding: "40px" }}>
      <h1>Browse Jobs</h1>
      <p style={{ color: "#aaa", marginBottom: "24px" }}>
        Click Apply to add a posting to your job tracker.
      </p>

      {error && <p style={{ color: "red" }}>{error}</p>}

      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {postings.map((posting) => (
          <div
            key={posting.id}
            style={{
              border: "1px solid #333",
              borderRadius: "8px",
              padding: "20px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
            }}
          >
            <div>
              <h3 style={{ margin: "0 0 4px" }}>{posting.title}</h3>
              <p style={{ margin: "0 0 4px", color: "#aaa" }}>
                {posting.company} — {posting.location}
              </p>
              <p style={{ margin: "0 0 4px", fontSize: "14px" }}>{posting.description}</p>
              <p style={{ margin: "0", fontSize: "13px", color: "#4caf50" }}>
                {posting.salary_range} · {posting.job_type}
              </p>
            </div>
            <div style={{ marginLeft: "24px", minWidth: "100px", textAlign: "right" }}>
              {applied[posting.id] === true ? (
                <span style={{ color: "#4caf50" }}>Applied!</span>
              ) : applied[posting.id] ? (
                <span style={{ color: "#f44336", fontSize: "13px" }}>{applied[posting.id]}</span>
              ) : (
                <button
                  onClick={() => handleApply(posting)}
                  style={{
                    background: "#1976d2",
                    color: "#fff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  Apply
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
