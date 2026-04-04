import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function BrowseJobs() {
  const { token } = useAuth();
  const [postings, setPostings] = useState([]); // Stays as an array by default
  const [applied, setApplied] = useState({});
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setError("Please log in to view job postings.");
      return;
    }

    fetch("http://127.0.0.1:8000/postings", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        const data = await res.json();
        
        // 1. Check for the 401/403 errors specifically
        if (res.status === 401 || res.status === 403) {
          throw new Error("Your session has expired or you are not authorized. Please log in again.");
        }

        // 2. Ensure the data is actually an array before saving it
        if (!res.ok || !Array.isArray(data)) {
          throw new Error("Failed to load a valid list of jobs.");
        }

        setPostings(data);
        setError(""); // Clear any previous errors
      })
      .catch((err) => {
        setError(err.message);
        setPostings([]); // Reset to empty array so .map() doesn't crash
      });
  }, [token]);

  const handleApply = async (posting) => {
    try {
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
    } catch (err) {
      setError("Could not connect to the server to apply.");
    }
  };

  return (
    <div className="page">
      <h1>Browse Jobs</h1>
      
      {/* Display a clear error message if the 401 occurs */}
      {error && (
        <div className="msg-error" style={{ marginBottom: "20px", padding: "10px", backgroundColor: "#ffebee", color: "#c62828", borderRadius: "4px" }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {/* Use the optional chaining (?.) or Array check to be extra safe */}
        {Array.isArray(postings) && postings.length > 0 ? (
          postings.map((posting) => (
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
                  <button onClick={() => handleApply(posting)}>Apply</button>
                )}
              </div>
            </div>
          ))
        ) : (
          !error && <p style={{ color: "var(--text-muted)" }}>No jobs available at the moment.</p>
        )}
      </div>
    </div>
  );
}