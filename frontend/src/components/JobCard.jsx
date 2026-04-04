import { useState } from "react";
import { useNavigate } from "react-router-dom"; // Use navigate for the whole card
import { useAuth } from "../context/AuthContext";

export default function JobCard({ job }) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [currentStage, setCurrentStage] = useState(job.stage || "Saved");

  const handleStageChange = async (e) => {
    // CRITICAL: This stops the click from "bubbling up" to the card
    e.stopPropagation(); 
    
    const newStage = e.target.value;
    setCurrentStage(newStage);

    try {
      await fetch(`http://127.0.0.1:8000/jobs/${job.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...job, stage: newStage }), 
      });
    } catch (err) {
      setCurrentStage(job.stage);
      console.error("Error updating stage:", err);
    }
  };

  return (
    <div 
      className="card" 
      onClick={() => navigate(`/jobs/${job.id}`)} // Clicking anywhere opens details
      style={{ 
        padding: "16px", 
        marginBottom: "16px", 
        cursor: "pointer", // Shows the pointer finger so user knows it's clickable
        transition: "transform 0.1s ease-in-out"
      }}
      onMouseEnter={(e) => e.currentTarget.style.transform = "scale(1.01)"}
      onMouseLeave={(e) => e.currentTarget.style.transform = "scale(1)"}
    >
      
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "8px" }}>
        <h3 style={{ margin: 0, fontSize: "1.1rem" }}>{job.title}</h3>
        <span style={{ fontSize: "0.85em", color: "var(--text-muted)" }}>
          {job.activity_date}
        </span>
      </div>

      <p style={{ margin: "0 0 12px 0", color: "var(--text-muted)", fontSize: "0.9em" }}>
        {job.company} — {job.location}
      </p>

      <div onClick={(e) => e.stopPropagation()}> {/* Prevents navigation when clicking near the dropdown */}
        <select
          value={currentStage}
          onChange={handleStageChange}
          onClick={(e) => e.stopPropagation()} // Extra safety for the dropdown click
          style={{
            padding: "4px 12px",
            borderRadius: "16px",
            border: "1px solid var(--primary)",
            backgroundColor: "rgba(59, 130, 246, 0.1)", 
            color: "var(--primary)",
            fontSize: "0.85em",
            fontWeight: "bold",
            cursor: "pointer"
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