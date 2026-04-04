import { useEffect, useState } from "react"; 
import { useParams, useNavigate } from "react-router-dom"; 
import { useAuth } from "../context/AuthContext"; 

export default function JobDetail() {
  const { id } = useParams(); 
  const { token } = useAuth(); 
  const navigate = useNavigate(); 

  const [form, setForm] = useState({
    title: "",
    company: "",
    location: "",
    stage: "",
    activity_date: "",
    deadline: "",
    contact_notes: "",
  });

  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!id || !token) return;
    setIsLoading(true);

    fetch(`http://127.0.0.1:8000/jobs/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 403) {
          setError("Access denied: you do not own this job (403 Forbidden)");
          return;
        }

        const data = await res.json();
        if (!res.ok) {
          setError("Job not found");
          return;
        }

        setForm(data); 
      })
      .catch(() => setError("Failed to load job. Check your connection or backend server."))
      .finally(() => setIsLoading(false));
  }, [id, token]);

  const handleChange = (e) => {
    setSaved(false);
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleStageChange = async (e) => {
    const newStage = e.target.value;
    const updatedForm = { ...form, stage: newStage };
    
    setForm(updatedForm); 
    setError("");
    
    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: { 
          "Content-Type": "application/json", 
          Authorization: `Bearer ${token}` 
        },
        body: JSON.stringify(updatedForm), 
      });

      if (res.status === 403) {
        setError("Access denied: you do not own this job (403 Forbidden)");
        return;
      }

      if (!res.ok) throw new Error("Failed to update stage");

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setError("");

    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });

      if (res.status === 403) {
        setError("Access denied: you do not own this job (403 Forbidden)");
        return;
      }

      if (!res.ok) throw new Error("Failed to save changes");

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    }
  };

  if (error) return (
    <div className="page">
      <button className="btn-secondary" onClick={() => navigate("/")} style={{ marginBottom: "20px" }}>
        &larr; Back to Dashboard
      </button>
      <p className="msg-error">{error}</p>
    </div>
  );

  if (isLoading) return <div className="page"><p style={{ color: "var(--text-muted)", textAlign: "center" }}>Loading Job Details...</p></div>;

  return (
    <div className="page" style={{ maxWidth: "1000px", margin: "0 auto" }}>
      
      {/* Top Bar with Stage Control */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
        <button className="btn-secondary" onClick={() => navigate("/")}>
          &larr; Back to Dashboard
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <label style={{ fontWeight: "bold", color: "var(--text-muted)" }}>Pipeline Stage:</label>
          <select 
            name="stage"
            value={form.stage || "Saved"} 
            onChange={handleStageChange}
            style={{ 
              padding: "8px", 
              borderRadius: "6px", 
              border: "2px solid var(--primary)", 
              backgroundColor: "var(--bg-card)", 
              color: "var(--text-main)", 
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

      <h1>{form.title || "Job Detail"} at {form.company || "Company"}</h1>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px", marginTop: "24px" }}>
        
        {/* LEFT COLUMN: Overview Panel */}
        <div className="card">
          <h2 style={{ fontSize: "1.2rem", marginBottom: "16px", borderBottom: "1px solid var(--border)", paddingBottom: "8px" }}>
            Overview
          </h2>
          
          <form onSubmit={handleSubmit} className="form-group">
            <label style={{ fontSize: "0.85em", color: "var(--text-muted)", fontWeight: "bold" }}>Job Title</label>
            <input name="title" value={form.title || ""} onChange={handleChange} style={{ marginBottom: "12px" }} />
            
            <label style={{ fontSize: "0.85em", color: "var(--text-muted)", fontWeight: "bold" }}>Company</label>
            <input name="company" value={form.company || ""} onChange={handleChange} style={{ marginBottom: "12px" }} />
            
            <label style={{ fontSize: "0.85em", color: "var(--text-muted)", fontWeight: "bold" }}>Location</label>
            <input name="location" value={form.location || ""} onChange={handleChange} style={{ marginBottom: "12px" }} />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "12px" }}>
              <div>
                <label style={{ fontSize: "0.85em", color: "var(--text-muted)", fontWeight: "bold" }}>Activity Date</label>
                <input name="activity_date" type="date" value={form.activity_date || ""} onChange={handleChange} />
              </div>
              <div>
                <label style={{ fontSize: "0.85em", color: "var(--text-muted)", fontWeight: "bold" }}>Deadline</label>
                <input name="deadline" type="date" value={form.deadline || ""} onChange={handleChange} />
              </div>
            </div>

            <button type="submit" className="btn-primary" style={{ width: "100%", marginTop: "10px" }}>Save Core Details</button>
            {saved && <p className="msg-success" style={{ textAlign: "center", marginTop: "10px" }}>Details updated!</p>}
          </form>
        </div>

        {/* RIGHT COLUMN: Notes & Timeline Prep */}
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          
          <div className="card">
            <h2 style={{ fontSize: "1.2rem", marginBottom: "16px", borderBottom: "1px solid var(--border)", paddingBottom: "8px" }}>
              Recruiter / Contact Notes
            </h2>
            <textarea
              name="contact_notes"
              placeholder="Record email addresses, names, and phone screening notes here..."
              value={form.contact_notes || ""}
              onChange={handleChange}
              onBlur={handleSubmit} 
              rows="6"
              style={{ width: "100%", padding: "10px", borderRadius: "4px", border: "1px solid #ccc", fontFamily: "inherit", resize: "vertical" }}
            />
            <p style={{ fontSize: "0.8em", color: "var(--text-muted)", marginTop: "8px", textAlign: "right" }}>
              *Notes auto-save when you click away
            </p>
          </div>

          <div className="card" style={{ opacity: 0.5 }}>
            <h2 style={{ fontSize: "1.2rem", marginBottom: "16px" }}>Activity Timeline</h2>
            <p style={{ fontSize: "0.9em" }}>[Task S2-010 will build the timeline history here]</p>
          </div>

        </div>
      </div>
    </div>
  );
}