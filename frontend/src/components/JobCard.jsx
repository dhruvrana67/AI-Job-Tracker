import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function JobCard({ job }) {
  const { token } = useAuth();
  
  // Manage the stage state locally for instant UI updates
  const [currentStage, setCurrentStage] = useState(job.stage || "Saved");

  const handleStageChange = async (e) => {
    const newStage = e.target.value;
    setCurrentStage(newStage); // Updates the card instantly

    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${job.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...job, stage: newStage }), 
      });

      if (!res.ok) {
        // Revert the dropdown if the server fails
        setCurrentStage(job.stage); 
        console.error("Failed to update stage on server");
      }
    } catch (err) {
      setCurrentStage(job.stage);
      console.error("Network error updating stage:", err);
    }
  };

  return (
    <div className="card" style={{ padding: "16px", marginBottom: "16px" }}>
      
      {/* Top Row: Title & Date */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
        <Link to={`/jobs/${job.id}`} style={{ textDecoration: "none", color: "inherit" }}>
          <h3 style={{ margin: 0, fontSize: "1.1rem" }}>{job.title}</h3>
        </Link>
        <span style={{ fontSize: "0.85em", color: "var(--text-muted)" }}>
          {job.activity_date}
        </span>
      </div>

      {/* Middle Row: Company & Location */}
      <p style={{ margin: "0 0 12px 0", color: "var(--text-muted)", fontSize: "0.9em" }}>
        {job.company} — {job.location}
      </p>

      {/* Bottom Row: Interactive Stage Pill */}
      <div>
        <select
          value={currentStage}
          onChange={handleStageChange}
          style={{
            padding: "4px 12px",
            borderRadius: "16px",
            border: "1px solid var(--primary)",
            backgroundColor: "rgba(59, 130, 246, 0.1)", 
            color: "var(--primary)",
            fontSize: "0.85em",
            fontWeight: "bold",
            cursor: "pointer",
            outline: "none"
          }}
        >
          <option value="Saved">Saved</option>
          <option value="Applied">Applied</option>
          <option value="Interviewing">Interviewing</option>
          <option value="Offer">Offer</option>
          <option value="Rejected">Rejected</option>
        </select>
      </div>

    </div>
  );
}