import { useEffect, useState } from "react"; // Re-enabled useEffect
import { useParams, useNavigate } from "react-router-dom"; // Re-enabled useParams
import { useAuth } from "../context/AuthContext"; // Re-enabled useAuth

export default function JobDetail() {
  const { id } = useParams(); // Active
  const { token } = useAuth(); // Active
  const navigate = useNavigate();

  // 1. Initial state starts with Mock Data (Seed data)
  const [form, setForm] = useState({
    title: "Software Engineer",
    company: "One Piece Tech",
    location: "New York, NY",
    stage: "Interviewing",
    activity_date: "2026-04-03",
    deadline: "2026-04-15",
    contact_notes: "Mock recruiter contact: Nami. Interview scheduled for Friday."
  });

  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // 2. REINSTATED: Fetch request to get real data from Supabase/Backend
  useEffect(() => {
    if (!id || !token) return;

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
        setForm(data); // Overwrites mock data with real database data
      })
      .catch(() => setError("Failed to load job. Check your connection or backend server."));
  }, [id, token]);

  const handleChange = (e) => {
    setSaved(false);
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  // 3. REINSTATED: Real handleSubmit to save changes to the database
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    
    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: { 
          "Content-Type": "application/json", 
          Authorization: `Bearer ${token}` 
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

  return (
    <div className="page">
      <button className="btn-secondary" onClick={() => navigate("/")} style={{ marginBottom: "20px" }}>
        &larr; Back
      </button>
      <h1>Edit Job</h1>

      <div className="card">
        <form onSubmit={handleSubmit} className="form-group">
          <input name="title" placeholder="Job Title" value={form.title} onChange={handleChange} />
          <input name="company" placeholder="Company" value={form.company} onChange={handleChange} />
          <input name="location" placeholder="Location" value={form.location} onChange={handleChange} />
          <input name="stage" placeholder="Stage (Applied, Interview...)" value={form.stage} onChange={handleChange} />
          <input name="activity_date" type="date" value={form.activity_date} onChange={handleChange} />
          
          {/* S2-007 Fields */}
          <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px", marginBottom: "10px" }}>
            <label style={{ fontSize: "0.9em", color: "var(--text-muted)" }}>Deadline</label>
            <input name="deadline" type="date" value={form.deadline || ""} onChange={handleChange} />
            <textarea 
              name="contact_notes" 
              placeholder="Recruiter / Contact Notes" 
              value={form.contact_notes || ""} 
              onChange={handleChange} 
              rows="3" 
              style={{ padding: "10px", borderRadius: "4px", border: "1px solid #ccc", fontFamily: "inherit" }}
            />
          </div>

          <button type="submit" className="btn-primary" style={{ width: "100%" }}>Save Changes</button>
        </form>
        {saved && <p className="msg-success">Changes saved to database! ✔</p>}
        {error && <p className="msg-error">{error}</p>}
      </div>
    </div>
  );
}