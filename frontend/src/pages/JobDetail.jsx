import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function JobDetail() {
  const { id } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("http://127.0.0.1:8000/jobs", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        const job = data.find((j) => String(j.id) === id);
        if (job) setForm(job);
        else setError("Job not found");
      })
      .catch(() => setError("Failed to load job"));
  }, [id, token]);

  const handleChange = (e) => {
    setSaved(false);
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error();
      setSaved(true);
    } catch {
      setError("Failed to save job");
    }
  };

  if (error) return <div style={{ padding: "40px" }}><p>{error}</p></div>;
  if (!form) return <div style={{ padding: "40px" }}><p>Loading...</p></div>;

  return (
    <div style={{ padding: "40px" }}>
      <button onClick={() => navigate("/")} style={{ marginBottom: "20px" }}>
        &larr; Back
      </button>
      <h1>Edit Job</h1>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "400px" }}>
        <input name="title" placeholder="Job Title" value={form.title} onChange={handleChange} />
        <input name="company" placeholder="Company" value={form.company} onChange={handleChange} />
        <input name="location" placeholder="Location" value={form.location} onChange={handleChange} />
        <input name="stage" placeholder="Stage (Applied, Interview...)" value={form.stage} onChange={handleChange} />
        <input name="activity_date" type="date" value={form.activity_date} onChange={handleChange} />
        <button type="submit" style={{ width: "120px" }}>Save Changes</button>
      </form>

      {saved && <p style={{ color: "#4caf50", marginTop: "12px" }}>Job saved!</p>}
    </div>
  );
}
