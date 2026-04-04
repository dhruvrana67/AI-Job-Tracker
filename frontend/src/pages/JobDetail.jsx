import { useState /*, useEffect */ } from "react"; // Commented out unused useEffect
import { /* useParams, */ useNavigate } from "react-router-dom"; // Commented out unused useParams
// import { useAuth } from "../context/AuthContext"; // Commented out unused import

export default function JobDetail() {
  // const { id } = useParams(); // Commented out unused id
  // const { token } = useAuth(); // Commented out unused token
  const navigate = useNavigate();

  // 1. Initialize with Mock Data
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
  const [error /*, setError */] = useState(""); // Commented out setError as it's not called

  // 2. Commented out the fetch request
  /*
  useEffect(() => {
    fetch(`http://127.0.0.1:8000/jobs/${id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 403) {
          setError("Access denied: you do not own this job (403 Forbidden)");
          return;
        }
        const data = await res.json();
        if (!res.ok) { setError("Job not found"); return; }
        setForm(data);
      })
      .catch(() => setError("Failed to load job"));
  }, [id, token]);
  */

  const handleChange = (e) => {
    setSaved(false);
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  // 3. Mock handleSubmit
  const handleSubmit = async (e) => {
    e.preventDefault();
    console.log("Mock Save - Local State:", form);
    
    setSaved(true);
    setTimeout(() => setSaved(false), 2000); 
    
    /* try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      });
      if (res.status === 403) {
        setError("Access denied: you do not own this job (403 Forbidden)");
        return;
      }
      if (!res.ok) throw new Error();
      setSaved(true);
    } catch {
      setError("Failed to save job");
    }
    */
  };

  if (error) return <div className="page"><p className="msg-error">{error}</p></div>;
  if (!form) return <div className="page"><p style={{ color: "var(--text-muted)" }}>Loading...</p></div>;

  return (
    <div className="page">
      <button className="btn-secondary" onClick={() => navigate("/")} style={{ marginBottom: "20px" }}>
        &larr; Back
      </button>
      <h1>Edit Job <span style={{ fontSize: '0.5em', color: 'orange' }}>(MOCK MODE)</span></h1>

      <div className="card">
        <form onSubmit={handleSubmit} className="form-group">
          <input name="title" placeholder="Job Title" value={form.title} onChange={handleChange} />
          <input name="company" placeholder="Company" value={form.company} onChange={handleChange} />
          <input name="location" placeholder="Location" value={form.location} onChange={handleChange} />
          <input name="stage" placeholder="Stage (Applied, Interview...)" value={form.stage} onChange={handleChange} />
          <input name="activity_date" type="date" value={form.activity_date} onChange={handleChange} />
          
          {/* S2-007: Deadline and Contact Notes */}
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

          <button type="submit" style={{ width: "100%" }}>Save Changes (Mock)</button>
        </form>
        {saved && <p className="msg-success">Changes saved to local state!</p>}
      </div>
    </div>
  );
}