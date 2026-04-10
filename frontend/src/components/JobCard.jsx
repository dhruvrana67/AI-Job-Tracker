import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function JobCard({ job }) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [currentStage, setCurrentStage] = useState(job.stage || "Saved");

  const handleStageChange = async (e) => {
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
      className="job-card"
      onClick={() => navigate(`/job/${job.id}`)}
    >
      <div className="job-card-main">
        <div className="job-card-top">
          <div>
            <h3 className="job-card-title">{job.title}</h3>
            <p className="job-card-sub">
              {job.company} {job.location ? `• ${job.location}` : ""}
            </p>
          </div>
          <span className="job-card-date">
            Updated {job.activity_date}
          </span>
        </div>

        <div className="job-card-meta">
          <span className="job-card-badge">{currentStage}</span>
          {job.deadline ? (
            <span className="job-card-meta-item">Deadline: {job.deadline}</span>
          ) : null}
        </div>

        {job.contact_notes ? (
          <p className="job-card-notes">
            {job.contact_notes}
          </p>
        ) : (
          <p className="job-card-notes job-card-notes-muted">
            Add contact notes or updates to keep track of this opportunity.
          </p>
        )}
      </div>

      <div className="job-card-actions" onClick={(e) => e.stopPropagation()}>
        <select
          value={currentStage}
          onChange={handleStageChange}
          onClick={(e) => e.stopPropagation()}
          className="job-card-stage-select"
        >
          <option value="Saved">Saved</option>
          <option value="Applied">Applied</option>
          <option value="Interviewing">Interviewing</option>
          <option value="Offer">Offer</option>
          <option value="Rejected">Rejected</option>
        </select>
        <button
          type="button"
          className="job-card-view"
          onClick={() => navigate(`/job/${job.id}`)}
        >
          View details
        </button>
      </div>
    </div>
  );
}
