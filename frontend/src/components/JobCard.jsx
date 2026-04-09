import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const STAGE_STYLES = {
  Saved:        { bg: "rgba(100,116,139,0.12)", color: "#64748b",  border: "#94a3b8" },
  Applied:      { bg: "rgba(59,130,246,0.12)",  color: "#3b82f6",  border: "#3b82f6" },
  Interviewing: { bg: "rgba(217,119,6,0.12)",   color: "#d97706",  border: "#d97706" },
  Offer:        { bg: "rgba(22,163,74,0.12)",   color: "#16a34a",  border: "#16a34a" },
  Rejected:     { bg: "rgba(220,38,38,0.12)",   color: "#dc2626",  border: "#dc2626" },
};

function getDeadlineUrgency(deadline) {
  if (!deadline) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dl = new Date(deadline);
  const days = Math.ceil((dl - today) / (1000 * 60 * 60 * 24));
  if (days < 0)   return { label: "Overdue",          color: "#dc2626", bg: "rgba(220,38,38,0.12)" };
  if (days === 0) return { label: "Due today",         color: "#dc2626", bg: "rgba(220,38,38,0.12)" };
  if (days <= 3)  return { label: `Due in ${days}d`,   color: "#d97706", bg: "rgba(217,119,6,0.12)" };
  if (days <= 7)  return { label: `Due in ${days}d`,   color: "#d97706", bg: "rgba(217,119,6,0.12)" };
  return null;
}

const LABEL_STYLE = {
  fontSize: "0.7rem",
  color: "var(--text-muted)",
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  marginBottom: "3px",
};

export default function JobCard({ job }) {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [currentStage, setCurrentStage] = useState(job.stage || "Saved");
  const [isExpanded, setIsExpanded] = useState(false);

  const stageStyle = STAGE_STYLES[currentStage] || STAGE_STYLES.Saved;
  const urgency = getDeadlineUrgency(job.deadline);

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
    } catch {
      setCurrentStage(job.stage);
    }
  };

  return (
    <div
      className="card"
      style={{ padding: "16px", cursor: "pointer", transition: "box-shadow 0.15s" }}
      onClick={() => setIsExpanded((p) => !p)}
      onMouseEnter={(e) => (e.currentTarget.style.boxShadow = "var(--shadow-md)")}
      onMouseLeave={(e) => (e.currentTarget.style.boxShadow = "var(--shadow-sm)")}
    >
      {/* ── Collapsed header (always visible) ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 style={{ margin: "0 0 3px", fontSize: "1rem" }}>{job.title}</h3>
          <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.875rem" }}>
            {job.company}{job.location ? ` — ${job.location}` : ""}
          </p>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "5px", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            {job.activity_date && (
              <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{job.activity_date}</span>
            )}
            <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>
              {isExpanded ? "▲" : "▼"}
            </span>
          </div>
          <div style={{ display: "flex", gap: "5px", alignItems: "center" }}>
            {urgency && (
              <span style={{
                padding: "2px 8px",
                borderRadius: "99px",
                fontSize: "0.72rem",
                fontWeight: 600,
                background: urgency.bg,
                color: urgency.color,
                border: `1px solid ${urgency.color}`,
              }}>
                {urgency.label}
              </span>
            )}
            <span style={{
              padding: "2px 10px",
              borderRadius: "99px",
              fontSize: "0.75rem",
              fontWeight: 600,
              background: stageStyle.bg,
              color: stageStyle.color,
              border: `1px solid ${stageStyle.border}`,
            }}>
              {currentStage}
            </span>
          </div>
        </div>
      </div>

      {/* ── Expanded job detail section ── */}
      {isExpanded && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ marginTop: "16px", paddingTop: "16px", borderTop: "1px solid var(--border)" }}
        >
          {/* Detail fields */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: "14px",
            marginBottom: "14px",
          }}>
            <div>
              <div style={LABEL_STYLE}>Company</div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-strong)" }}>{job.company || "—"}</div>
            </div>
            <div>
              <div style={LABEL_STYLE}>Location</div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-strong)" }}>{job.location || "—"}</div>
            </div>
            <div>
              <div style={LABEL_STYLE}>Activity Date</div>
              <div style={{ fontSize: "0.875rem", color: "var(--text-strong)" }}>{job.activity_date || "—"}</div>
            </div>
            <div>
              <div style={LABEL_STYLE}>Deadline</div>
              <div style={{
                fontSize: "0.875rem",
                color: urgency ? urgency.color : "var(--text-strong)",
                fontWeight: urgency ? 600 : 400,
              }}>
                {job.deadline || "—"}
                {urgency && <span style={{ marginLeft: "5px", fontSize: "0.78rem" }}>({urgency.label})</span>}
              </div>
            </div>
          </div>

          {/* Stage selector */}
          <div style={{ marginBottom: "14px" }}>
            <div style={LABEL_STYLE}>Stage</div>
            <select
              value={currentStage}
              onChange={handleStageChange}
              style={{
                padding: "4px 12px",
                borderRadius: "16px",
                border: `1px solid ${stageStyle.border}`,
                background: stageStyle.bg,
                color: stageStyle.color,
                fontSize: "0.82rem",
                fontWeight: 600,
                cursor: "pointer",
                width: "auto",
              }}
            >
              <option value="Saved">Saved</option>
              <option value="Applied">Applied</option>
              <option value="Interviewing">Interviewing</option>
              <option value="Offer">Offer</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>

          {/* Notes preview */}
          {job.contact_notes && (
            <div style={{ marginBottom: "14px" }}>
              <div style={LABEL_STYLE}>Notes</div>
              <p style={{ fontSize: "0.875rem", color: "var(--text)", lineHeight: 1.55, margin: 0 }}>
                {job.contact_notes.length > 180
                  ? `${job.contact_notes.slice(0, 180)}…`
                  : job.contact_notes}
              </p>
            </div>
          )}

          <button onClick={() => navigate(`/job/${job.id}`)}>
            Open Full Details →
          </button>
        </div>
      )}
    </div>
  );
}
