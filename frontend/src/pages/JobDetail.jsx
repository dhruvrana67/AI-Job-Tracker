import { useEffect, useState, useCallback } from "react"; 
import { useParams, useNavigate } from "react-router-dom"; 
import { useAuth } from "../context/AuthContext"; 
import PageShell from "../components/PageShell";

export default function JobDetail() {
  const { id } = useParams(); 
  const { token } = useAuth(); 
  const navigate = useNavigate(); 

  const [form, setForm] = useState({
    title: "", company: "", location: "", stage: "",
    activity_date: "", deadline: "", contact_notes: "",
    response_status: "", response_date: "",
  });
  
  const [events, setEvents] = useState([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const formatDate = (isoStr) => {
    const date = new Date(isoStr);
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const fetchJobData = useCallback(async () => {
    if (!id || !token) return;
    
    setIsLoading(true);
    try {
      const jobRes = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (jobRes.status === 404) {
        setError("Job not found in database.");
        return;
      }

      const jobData = await jobRes.json();
      if (jobRes.ok) {
        setForm(jobData);
      } else {
        setError(`Server error: ${jobRes.status}`);
      }

      const eventRes = await fetch(`http://127.0.0.1:8000/jobs/${id}/events`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (eventRes.ok) {
        const eventData = await eventRes.json();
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
    setForm({ ...form, [e.target.name]: e.target.value });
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
      // 3. NETWORK REQUEST: Send the updated stage to the backend `update_job` route
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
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
    if (e && e.preventDefault) e.preventDefault();
    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 3000);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  if (isLoading) return <PageShell><p style={{textAlign: "center"}}>Loading...</p></PageShell>;

  return (
    <PageShell maxWidth="1000px">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <button className="btn-secondary" onClick={() => navigate("/")}>&larr; Back</button>
        
        {/* Added dynamic feedback for Lint and UX */}
        <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
          {saved && <span style={{ color: "var(--success)", fontSize: "0.9rem", fontWeight: "bold" }}>Changes Saved!</span>}
          {error && <span style={{ color: "var(--error)", fontSize: "0.9rem" }}>{error}</span>}
          
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <label style={{ fontWeight: "bold", color: "var(--text-muted)" }}>Stage:</label>
            <select value={form.stage || "Saved"} onChange={handleStageChange} className="select-pill">
              <option value="Saved">Saved</option>
              <option value="Applied">Applied</option>
              <option value="Interviewing">Interviewing</option>
              <option value="Offer">Offer</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>
      </div>

      <h1>{form.title} at {form.company}</h1>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px", marginTop: "24px" }}>
        
        <div className="card">
          <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Overview</h2>
          <form onSubmit={handleSubmit} className="form-group">
            <label>Job Title</label>
            <input name="title" value={form.title || ""} onChange={handleChange} />
            <label>Company</label>
            <input name="company" value={form.company || ""} onChange={handleChange} />
            <label>Location</label>
            <input name="location" value={form.location || ""} onChange={handleChange} />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div><label>Activity Date</label><input name="activity_date" type="date" value={form.activity_date || ""} onChange={handleChange} /></div>
              <div><label>Deadline</label><input name="deadline" type="date" value={form.deadline || ""} onChange={handleChange} /></div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div>
                <label>Response Status</label>
                <select
                  name="response_status"
                  value={form.response_status || ""}
                  onChange={handleChange}
                >
                  <option value="">Not tracked</option>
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
            <button type="submit" className="btn-primary" style={{ width: "100%", marginTop: "15px" }}>Save Details</button>
          </form>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          
          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Activity Timeline</h2>
            <div style={{ maxHeight: "300px", overflowY: "auto", paddingRight: "10px" }}>
              {events.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>No history recorded yet.</p>
              ) : (
                events.map((ev) => (
                  <div key={ev.id} style={{ padding: "10px 0", borderLeft: "2px solid var(--primary)", paddingLeft: "15px", position: "relative", marginBottom: "10px" }}>
                    <div style={{ width: "10px", height: "10px", borderRadius: "50%", background: "var(--primary)", position: "absolute", left: "-6px", top: "15px" }}></div>
                    <div style={{ fontSize: "0.85em", fontWeight: "bold" }}>
                      Moved to {ev.new_stage}
                    </div>
                    <div style={{ fontSize: "0.75em", color: "var(--text-muted)" }}>
                      {formatDate(ev.created_at)} • From {ev.old_stage || "None"}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Contact Notes</h2>
            <textarea name="contact_notes" value={form.contact_notes || ""} onChange={handleChange} onBlur={handleSubmit} rows="4" style={{ width: "100%" }} />
          </div>

        </div>
      </div>
    </PageShell>
  );
}
