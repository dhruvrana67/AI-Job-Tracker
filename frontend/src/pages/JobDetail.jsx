import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const API_BASE = "http://127.0.0.1:8000";

const defaultForm = {
  title: "",
  company: "",
  location: "",
  stage: "Saved",
  activity_date: "",
  deadline: "",
  job_details: "",
  job_requirements: "",
  contact_notes: "",

  response_status: "Not tracked",
  response_date: "",

  interview_round: "",
  interview_type: "",
  interview_date: "",
  interviewer_name: "",
  interview_location: "",
  interview_notes: "",

  follow_up_status: "Not tracked",
  follow_up_date: "",
  follow_up_notes: "",
  reminder_status: "Not tracked",
  reminder_date: "",
};

export default function JobDetail() {
  const { id } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState(defaultForm);
  const [events, setEvents] = useState([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);

  const normalizeJob = (jobData) => ({
    ...defaultForm,
    ...jobData,
    response_status: jobData?.response_status || "Not tracked",
    follow_up_status: jobData?.follow_up_status || "Not tracked",
    reminder_status: jobData?.reminder_status || "Not tracked",
  });

  const formatDateTime = (isoStr) => {
    if (!isoStr) return "";
    const date = new Date(isoStr);
    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getEventLabel = (ev) => {
    if (ev.event_type === "STAGE_CHANGE" || (!ev.event_type && ev.new_stage)) {
      return {
        title: `Moved to ${ev.new_stage}`,
        subtitle: `${formatDateTime(ev.created_at)} • From ${ev.old_stage || "None"}`,
      };
    }

    if (ev.event_type === "RESPONSE_STATUS") {
      return {
        title: `Response status updated to ${ev.new_stage || "Not tracked"}`,
        subtitle: `${formatDateTime(ev.created_at)} • From ${ev.old_stage || "Not tracked"}`,
      };
    }

    if (ev.event_type === "INTERVIEW_SCHEDULED") {
      return {
        title: "Interview scheduled",
        subtitle: `${formatDateTime(ev.created_at)} • ${ev.new_stage || "Date updated"}`,
      };
    }

    if (ev.event_type === "FOLLOW_UP_STATUS") {
      return {
        title: `Follow-up status updated to ${ev.new_stage || "Not tracked"}`,
        subtitle: `${formatDateTime(ev.created_at)} • From ${ev.old_stage || "Not tracked"}`,
      };
    }

    if (ev.event_type === "REMINDER_STATUS") {
      return {
        title: `Reminder status updated to ${ev.new_stage || "Not tracked"}`,
        subtitle: `${formatDateTime(ev.created_at)} • From ${ev.old_stage || "Not tracked"}`,
      };
    }

    return {
      title: "Update recorded",
      subtitle: formatDateTime(ev.created_at),
    };
  };

  const fetchJobData = useCallback(async () => {
    if (!id || !token) return;

    setIsLoading(true);
    setError("");

    try {
      const jobRes = await fetch(`${API_BASE}/jobs/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (jobRes.status === 404) {
        setError("Job not found in database.");
        setIsLoading(false);
        return;
      }

      const jobData = await jobRes.json();

      if (jobRes.ok) {
        setForm(normalizeJob(jobData));
      } else {
        setError(`Server error: ${jobRes.status}`);
      }

      // 1. DATA FETCH: Request the timeline history from the get_job_events backend route
      const eventRes = await fetch(`${API_BASE}/jobs/${id}/events`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (eventRes.ok) {
        // 2. UNWRAP PAYLOAD: Convert the backend JSON response into a JavaScript array
        const eventData = await eventRes.json();
        
        // 3. STATE STORAGE: Store the array into local React state. 
        // This immediately triggers React to re-render the Activity Timeline UI with fresh data.
        setEvents(eventData);
      }
    } catch {
      setError("Failed to connect to backend. Is the server running?");
    } finally {
      setIsLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    fetchJobData();
  }, [fetchJobData]);

  const handleChange = (e) => {
    setSaved(false);
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

 const handleStageChange = async (e) => {
    // 1. Capture the new stage selected by the user from the dropdown
    const newStage = e.target.value;
    
    // 2. OPTIMISTIC UI UPDATE: Instantly update the local state.
    // This makes the UI feel lightning-fast because the user sees the dropdown 
    // change immediately, without waiting for the server to respond.
    const updatedForm = { ...form, stage: newStage };
    setForm(updatedForm);

    try {
      const res = await fetch(`${API_BASE}/jobs/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(updatedForm),
      });

      if (res.ok) {
        // Show the temporary success checkmark/message
        setSaved(true);
        
        // 4. TIMELINE SYNCHRONIZATION (CRITICAL SPRINT 2 LOGIC):
        // The backend just generated a new timestamp log in the `job_events` table.
        // We MUST call fetchJobData() here to pull that brand new history array 
        // down to the frontend so the Activity Timeline updates on the screen instantly.
        fetchJobData();
        
        // Hide the success message after 3 seconds
        setTimeout(() => setSaved(false), 3000);
      }
    } catch (err) {
      // If the network drops or the server crashes, catch the error
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    if (e?.preventDefault) e.preventDefault();

    try {
      const res = await fetch(`${API_BASE}/jobs/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });

      if (res.ok) {
        setSaved(true);
        fetchJobData();
        setTimeout(() => setSaved(false), 3000);
      } else {
        const data = await res.json();
        setError(data.detail || "Failed to save changes");
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async () => {
    const confirmed = window.confirm(
      `Delete ${form.title} at ${form.company}? This cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    setError("");

    try {
      const res = await fetch(`${API_BASE}/jobs/${id}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.detail || "Failed to delete job");
      }

      navigate("/");
    } catch (err) {
      setIsDeleting(false);
      setError(err.message);
    }
  };

  if (isLoading) {
    return (
      <div className="page">
        <p style={{ textAlign: "center" }}>Loading...</p>
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: "1000px", margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "20px",
        }}
      >
        <button className="btn-secondary" onClick={() => navigate("/")}>
          &larr; Back
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
          {saved && (
            <span
              style={{
                color: "var(--success)",
                fontSize: "0.9rem",
                fontWeight: "bold",
              }}
            >
              Changes Saved!
            </span>
          )}

          {error && (
            <span style={{ color: "var(--error)", fontSize: "0.9rem" }}>
              {error}
            </span>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <label style={{ fontWeight: "bold", color: "var(--text-muted)" }}>
              Stage:
            </label>
            <select
              value={form.stage || "Saved"}
              onChange={handleStageChange}
              className="select-pill"
            >
              <option value="Saved">Saved</option>
              <option value="Applied">Applied</option>
              <option value="Interviewing">Interviewing</option>
              <option value="Offer">Offer</option>
              <option value="Rejected">Rejected</option>
            </select>
            <button
              type="button"
              className="btn-secondary"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting..." : "Delete Job"}
            </button>
          </div>
        </div>
      </div>

      <h1>
        {form.title} at {form.company}
      </h1>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "24px",
          marginTop: "24px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>
              Overview
            </h2>
            <div className="form-group">
              <label>Job Title</label>
              <input name="title" value={form.title || ""} onChange={handleChange} />

              <label>Company</label>
              <input name="company" value={form.company || ""} onChange={handleChange} />

              <label>Location</label>
              <input name="location" value={form.location || ""} onChange={handleChange} />

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div>
                  <label>Activity Date</label>
                  <input
                    name="activity_date"
                    type="date"
                    value={form.activity_date || ""}
                    onChange={handleChange}
                  />
                </div>

                <div>
                  <label>Deadline</label>
                  <input
                    name="deadline"
                    type="date"
                    value={form.deadline || ""}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div>
                  <label>Response Status</label>
                  <select
                    name="response_status"
                    value={form.response_status || "Not tracked"}
                    onChange={handleChange}
                  >
                    <option value="Not tracked">Not tracked</option>
                    <option value="Awaiting Response">Awaiting Response</option>
                    <option value="Responded">Responded</option>
                    <option value="No Response">No Response</option>
                  </select>
                </div>

                <div>
                  <label>Response Date</label>
                  <input
                    name="response_date"
                    type="date"
                    value={form.response_date || ""}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <button
                type="button"
                className="btn-primary"
                style={{ width: "100%", marginTop: "15px" }}
                onClick={handleSubmit}
              >
                Save Overview
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>
              Job Overview
            </h2>
            <div className="form-group">
              <label>Details</label>
              <textarea
                name="job_details"
                rows="5"
                placeholder="Paste the job summary, responsibilities, or important posting details..."
                value={form.job_details || ""}
                onChange={handleChange}
              />

              <label>Requirements</label>
              <textarea
                name="job_requirements"
                rows="5"
                placeholder="List required skills, qualifications, tools, or experience..."
                value={form.job_requirements || ""}
                onChange={handleChange}
              />

              <button
                type="button"
                className="btn-primary"
                style={{ width: "100%", marginTop: "15px" }}
                onClick={handleSubmit}
              >
                Save Job Overview
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>
              Interview Tracking
            </h2>
            <div className="form-group">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div>
                  <label>Interview Round</label>
                  <input
                    name="interview_round"
                    placeholder="Phone Screen, Final Round..."
                    value={form.interview_round || ""}
                    onChange={handleChange}
                  />
                </div>

                <div>
                  <label>Interview Type</label>
                  <select
                    name="interview_type"
                    value={form.interview_type || ""}
                    onChange={handleChange}
                  >
                    <option value="">Select type</option>
                    <option value="Recruiter Screen">Recruiter Screen</option>
                    <option value="Phone Screen">Phone Screen</option>
                    <option value="Technical">Technical</option>
                    <option value="Behavioral">Behavioral</option>
                    <option value="Onsite">Onsite</option>
                    <option value="Final Round">Final Round</option>
                  </select>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div>
                  <label>Interview Date</label>
                  <input
                    name="interview_date"
                    type="date"
                    value={form.interview_date || ""}
                    onChange={handleChange}
                  />
                </div>

                <div>
                  <label>Interviewer Name</label>
                  <input
                    name="interviewer_name"
                    placeholder="Who are you meeting with?"
                    value={form.interviewer_name || ""}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <label>Interview Location / Link</label>
              <input
                name="interview_location"
                placeholder="Zoom link, office, phone..."
                value={form.interview_location || ""}
                onChange={handleChange}
              />

              <label>Interview Notes</label>
              <textarea
                name="interview_notes"
                rows="4"
                placeholder="Prep notes, feedback, questions asked..."
                value={form.interview_notes || ""}
                onChange={handleChange}
              />

              <button
                type="button"
                className="btn-primary"
                style={{ width: "100%", marginTop: "15px" }}
                onClick={handleSubmit}
              >
                Save Interview Tracking
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>
              Follow-Up & Reminder Tracking
            </h2>
            <div className="form-group">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div>
                  <label>Follow-Up Status</label>
                  <select
                    name="follow_up_status"
                    value={form.follow_up_status || "Not tracked"}
                    onChange={handleChange}
                  >
                    <option value="Not tracked">Not tracked</option>
                    <option value="Planned">Planned</option>
                    <option value="Sent">Sent</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label>Follow-Up Date</label>
                  <input
                    name="follow_up_date"
                    type="date"
                    value={form.follow_up_date || ""}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <label>Follow-Up Notes</label>
              <textarea
                name="follow_up_notes"
                rows="3"
                placeholder="Who to follow up with, what to ask, next steps..."
                value={form.follow_up_notes || ""}
                onChange={handleChange}
              />

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "12px",
                }}
              >
                <div>
                  <label>Reminder Status</label>
                  <select
                    name="reminder_status"
                    value={form.reminder_status || "Not tracked"}
                    onChange={handleChange}
                  >
                    <option value="Not tracked">Not tracked</option>
                    <option value="Scheduled">Scheduled</option>
                    <option value="Snoozed">Snoozed</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label>Reminder Date</label>
                  <input
                    name="reminder_date"
                    type="date"
                    value={form.reminder_date || ""}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <button
                type="button"
                className="btn-primary"
                style={{ width: "100%", marginTop: "15px" }}
                onClick={handleSubmit}
              >
                Save Follow-Up & Reminder Tracking
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>
              Activity Timeline
            </h2>

            <div
              style={{
                maxHeight: "420px",
                overflowY: "auto",
                paddingRight: "10px",
              }}
            >
              {events.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>
                  No history recorded yet.
                </p>
              ) : (
                events.map((ev) => {
                  const label = getEventLabel(ev);

                  return (
                    <div
                      key={ev.id}
                      style={{
                        padding: "10px 0",
                        borderLeft: "2px solid var(--primary)",
                        paddingLeft: "15px",
                        position: "relative",
                        marginBottom: "10px",
                      }}
                    >
                      <div
                        style={{
                          width: "10px",
                          height: "10px",
                          borderRadius: "50%",
                          background: "var(--primary)",
                          position: "absolute",
                          left: "-6px",
                          top: "15px",
                        }}
                      ></div>

                      <div style={{ fontSize: "0.85em", fontWeight: "bold" }}>
                        {label.title}
                      </div>

                      <div
                        style={{
                          fontSize: "0.75em",
                          color: "var(--text-muted)",
                        }}
                      >
                        {label.subtitle}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>
              Contact Notes
            </h2>
            <textarea
              name="contact_notes"
              value={form.contact_notes || ""}
              onChange={handleChange}
              rows="5"
              style={{ width: "100%" }}
            />
            <button
              type="button"
              className="btn-primary"
              style={{ width: "100%", marginTop: "15px" }}
              onClick={handleSubmit}
            >
              Save Contact Notes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
