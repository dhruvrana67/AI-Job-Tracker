import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE } from "../lib/api";

export default function JobCard({ job, onJobUpdated }) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [currentStage, setCurrentStage] = useState(job.stage || "Saved");
  const [isDeleting, setIsDeleting] = useState(false);
  const [isArchiveBusy, setIsArchiveBusy] = useState(false);

  const formatDisplayDate = (value) => {
    if (!value) {
      return "";
    }

    const directMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (directMatch) {
      return `${directMatch[2]}-${directMatch[3]}-${directMatch[1]}`;
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
      return value;
    }

    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const day = String(parsed.getDate()).padStart(2, "0");
    const year = parsed.getFullYear();
    return `${month}-${day}-${year}`;
  };

  const handleStageChange = async (e) => {
    e.stopPropagation();

    const newStage = e.target.value;
    setCurrentStage(newStage);

    try {
      await fetch(`${API_BASE}/jobs/${job.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...job, stage: newStage }),
      });
      if (onJobUpdated) {
        onJobUpdated();
      }
    } catch (err) {
      setCurrentStage(job.stage);
      console.error("Error updating stage:", err);
    }
  };

  const handleDelete = async () => {
    const confirmed = window.confirm(
      `Delete ${job.title} at ${job.company}? This cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    setIsDeleting(true);

    try {
      const res = await fetch(`${API_BASE}/jobs/${job.id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        throw new Error("Failed to delete job");
      }

      if (onJobUpdated) {
        onJobUpdated();
      }
    } catch (err) {
      console.error("Error deleting job:", err);
      setIsDeleting(false);
    }
  };

  const handleArchiveToggle = async () => {
    const isArchived = Boolean(job.is_archived);
    const action = isArchived ? "restore" : "archive";
    const confirmed = window.confirm(
      `${isArchived ? "Restore" : "Archive"} ${job.title} at ${job.company}?`
    );

    if (!confirmed) {
      return;
    }

    setIsArchiveBusy(true);

    try {
      const res = await fetch(`${API_BASE}/jobs/${job.id}/${action}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        throw new Error(`Failed to ${action} job`);
      }

      if (onJobUpdated) {
        onJobUpdated();
      }
    } catch (err) {
      console.error(`Error ${action}ing job:`, err);
      setIsArchiveBusy(false);
    }
  };

  return (
    <article className="job-card">
      <div className="job-card-main">
        <div className="job-card-top">
          <div className="job-card-heading">
            <h3 className="job-card-title">{job.title}</h3>
            <p className="job-card-sub">
              {job.company} {job.location ? `• ${job.location}` : ""}
            </p>
          </div>
          <span className="job-card-date">
            Updated {formatDisplayDate(job.updated_at || job.activity_date || job.created_at)}
          </span>
        </div>

        <div className="job-card-meta">
          <span className="job-card-badge">{currentStage}</span>
          {job.is_archived ? (
            <span className="job-card-badge">Archived</span>
          ) : null}
        </div>

        {(
          job.activity_date
          || job.deadline
          || job.response_status
          || job.response_date
        ) ? (
          <div className="job-card-preview">
            {job.activity_date ? (
              <div className="job-card-preview-item">
                <span className="job-card-preview-label">Activity Date</span>
                <span className="job-card-preview-value">
                  {formatDisplayDate(job.activity_date)}
                </span>
              </div>
            ) : null}
            {job.deadline ? (
              <div className="job-card-preview-item">
                <span className="job-card-preview-label">Deadline</span>
                <span className="job-card-preview-value">
                  {formatDisplayDate(job.deadline)}
                </span>
              </div>
            ) : null}
            {job.response_status ? (
              <div className="job-card-preview-item">
                <span className="job-card-preview-label">Response Status</span>
                <span className="job-card-preview-value">{job.response_status}</span>
              </div>
            ) : null}
            {job.response_date ? (
              <div className="job-card-preview-item">
                <span className="job-card-preview-label">Response Date</span>
                <span className="job-card-preview-value">
                  {formatDisplayDate(job.response_date)}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}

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
          aria-label={`Stage for ${job.title} at ${job.company}`}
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
        <button
          type="button"
          className="btn-secondary"
          onClick={handleArchiveToggle}
          disabled={isArchiveBusy}
        >
          {isArchiveBusy
            ? job.is_archived ? "Restoring..." : "Archiving..."
            : job.is_archived ? "Restore" : "Archive"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={handleDelete}
          disabled={isDeleting}
        >
          {isDeleting ? "Deleting..." : "Delete"}
        </button>
      </div>
    </article>
  );
}
