import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function BrowseJobs() {
  const { token } = useAuth();
  
  // 1. Expanded Mock Data
  const [postings, setPostings] = useState([
    { 
      id: 1, title: "Software Engineer", company: "One Piece Tech", location: "Remote", 
      description: "Build the next generation of pirate tracking software.", 
      salary_range: "$120k - $150k", job_type: "Full-time" 
    },
    { 
      id: 2, title: "Frontend Developer", company: "Gringotts", location: "London, UK", 
      description: "Secure UI development for wizarding bank portals.", 
      salary_range: "£80k - £100k", job_type: "Contract" 
    },
    { 
      id: 3, title: "Data Scientist", company: "Capsule Corp", location: "West City", 
      description: "Analyze dragon radar signals and energy fluctuations.", 
      salary_range: "$140k - $180k", job_type: "Full-time" 
    },
    { 
      id: 4, title: "UI/UX Designer", company: "Hooli", location: "Palo Alto, CA", 
      description: "Designing the 'Box' interface for enterprise storage.", 
      salary_range: "$110k - $140k", job_type: "Full-time" 
    },
    { 
      id: 5, title: "Backend Engineer", company: "Pied Piper", location: "Remote", 
      description: "Optimizing middle-out compression algorithms.", 
      salary_range: "$130k - $165k", job_type: "Full-time" 
    }
  ]);
  
  const [applied, setApplied] = useState({});

  useEffect(() => {
    // Try to fetch real jobs if backend is up
    fetch("http://127.0.0.1:8000/postings", {
      headers: { Authorization: `Bearer ${token}` },
    })
    .then((res) => res.json())
    .then((data) => {
      if (Array.isArray(data) && data.length > 0) {
        setPostings(data);
      }
    })
    .catch(() => console.log("Backend not reached; using expanded mock list."));
  }, [token]);

  const handleApply = async (posting) => {
    // 1. Immediate UI Feedback
    setApplied((prev) => ({ ...prev, [posting.id]: true }));
    console.log(`Applying to ${posting.title} at ${posting.company}...`);

    // 2. Attempt real backend save
    try {
      await fetch(`http://127.0.0.1:8000/postings/${posting.id}/apply`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch (err) {
      console.warn("Network error during apply, but UI is updated locally.", err);
    }
  };

  return (
    <div className="page">
      <h1>Browse Jobs</h1>
      <p style={{ color: "var(--text-muted)", marginBottom: "20px" }}>
        Discover new opportunities and add them to your tracker.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {postings.map((posting) => (
          <div key={posting.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "20px" }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: "var(--text-strong)", fontSize: "16px" }}>{posting.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: "14px", margin: "4px 0 8px" }}>
                {posting.company} &mdash; {posting.location}
              </div>
              <p style={{ fontSize: "14px", color: "var(--text)", marginBottom: "10px", lineHeight: "1.4" }}>
                {posting.description}
              </p>
              
              <span style={{ fontSize: "13px", color: "var(--success)", fontWeight: 500, backgroundColor: "rgba(76, 175, 80, 0.1)", padding: "4px 8px", borderRadius: "4px" }}>
                {posting.salary_range} &nbsp;&middot;&nbsp; {posting.job_type}
              </span>
            </div>
            
            <div style={{ marginLeft: "20px" }}>
              <button 
                className={applied[posting.id] ? "btn-secondary" : "btn-primary"}
                onClick={() => handleApply(posting)}
                disabled={applied[posting.id]}
                style={{ minWidth: "100px" }}
              >
                {applied[posting.id] ? "Applied ✔" : "Apply"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}