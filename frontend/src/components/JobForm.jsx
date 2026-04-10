import { useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function JobForm({ onJobCreated }) {
  const { token } = useAuth();
  const [form, setForm] = useState({
    title: "",
    company: "",
    location: "",
    stage: "",
    activity_date: "",
  });
  const [error, setError] = useState("");

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const newJob = { id: Date.now(), user_email: "", ...form };

    try {
      const res = await fetch("http://127.0.0.1:8000/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(newJob),
      });

      if (!res.ok) {
        setError("Failed to add job");
        return;
      }

      onJobCreated(newJob);
      setForm({ title: "", company: "", location: "", stage: "", activity_date: "" });
    } catch (err) {
      console.error(err);
      setError("Error connecting to server");
    }
  };

  return (
    <div className="card" style={{ marginBottom: "24px" }}>
      <h2 style={{ marginBottom: "16px", textAlign: "center" }}>Add a Job</h2>
      <form onSubmit={handleSubmit} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
        <input name="title" placeholder="Job Title" value={form.title} onChange={handleChange} />
        <input name="company" placeholder="Company" value={form.company} onChange={handleChange} />
        <input name="location" placeholder="Location" value={form.location} onChange={handleChange} />
        <input name="stage" placeholder="Stage (Applied, Interview...)" value={form.stage} onChange={handleChange} />
        <input name="activity_date" type="date" value={form.activity_date} onChange={handleChange} />
        <button type="submit">Add Job</button>
      </form>
      {error && <p className="msg-error">{error}</p>}
    </div>
  );
}
