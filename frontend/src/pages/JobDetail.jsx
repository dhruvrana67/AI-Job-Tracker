import { useEffect, useState } from "react"; 
import { useParams, useNavigate } from "react-router-dom"; 
import { useAuth } from "../context/AuthContext"; 

export default function JobDetail() {
  const { id } = useParams(); 
  const { token } = useAuth(); 
  const navigate = useNavigate(); 

  const [form, setForm] = useState({
    title: "", company: "", location: "", stage: "",
    activity_date: "", deadline: "", contact_notes: "",
  });
  
  // NEW: State for our timeline events
  const [events, setEvents] = useState([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  // Helper to make dates look pretty
  const formatDate = (isoStr) => {
    const date = new Date(isoStr);
    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const fetchJobData = async () => {
    // If 'id' from useParams is undefined, we can't fetch anything!
    if (!id || !token) {
      console.error("Missing ID or Token:", { id, token });
      return;
    }
    
    setIsLoading(true);
    try {
      // Backend stays PLURAL: /jobs/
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
        // If it's not okay, don't just redirect—let's see why
        setError(`Server error: ${jobRes.status}`);
      }

      // Fetch Timeline Events
      const eventRes = await fetch(`http://127.0.0.1:8000/jobs/${id}/events`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (eventRes.ok) {
        const eventData = await eventRes.json();
        setEvents(eventData);
      }

    } catch (err) {
      setError("Failed to connect to backend. Is the server running?");
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    fetchJobData();
  }, [id, token]);

  const handleChange = (e) => {
    setSaved(false);
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleStageChange = async (e) => {
    const newStage = e.target.value;
    const updatedForm = { ...form, stage: newStage };
    setForm(updatedForm); 
    
    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(updatedForm), 
      });

      if (res.ok) {
        setSaved(true);
        // Refresh events so the new transition shows up in the timeline immediately!
        fetchJobData();
        setTimeout(() => setSaved(false), 3000);
      }
    } catch (err) {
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

  if (isLoading) return <div className="page"><p style={{textAlign: "center"}}>Loading...</p></div>;

  return (
    <div className="page" style={{ maxWidth: "1000px", margin: "0 auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <button className="btn-secondary" onClick={() => navigate("/")}>&larr; Back</button>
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

      <h1>{form.title} at {form.company}</h1>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px", marginTop: "24px" }}>
        
        {/* LEFT: Overview Panel */}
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
            <button type="submit" className="btn-primary" style={{ width: "100%", marginTop: "15px" }}>Save Details</button>
          </form>
        </div>

        {/* RIGHT: Timeline & Notes */}
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          
          {/* REAL ACTIVITY TIMELINE (S2-010) */}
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
    </div>
  );
}