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
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const newJob = {
      id: Date.now(),
      user_email: "",
      ...form,
    };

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

      setForm({
        title: "",
        company: "",
        location: "",
        stage: "",
        activity_date: "",
      });
    } catch (err) {
      console.error(err);
      setError("Error connecting to server");
    }
  };

  return (
    <form onSubmit={handleSubmit} style={{ marginBottom: "40px" }}>
      <input name="title" placeholder="Job Title" value={form.title} onChange={handleChange} />
      <input name="company" placeholder="Company" value={form.company} onChange={handleChange} />
      <input name="location" placeholder="Location" value={form.location} onChange={handleChange} />
      <input name="stage" placeholder="Stage (Applied, Interview...)" value={form.stage} onChange={handleChange} />
      <input name="activity_date" type="date" value={form.activity_date} onChange={handleChange} />
      <button type="submit">Add Job</button>
      {error && <p style={{ color: "red", marginTop: "8px" }}>{error}</p>}
    </form>
  );
}
