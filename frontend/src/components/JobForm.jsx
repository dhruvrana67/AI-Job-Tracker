import { useState } from "react";

export default function JobForm({ onJobCreated }) {
  const [form, setForm] = useState({
    title: "",
    company: "",
    location: "",
    stage: "",
    activity_date: "",
    user_email: "test@gmail.com", // hardcoded for now
  });

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const newJob = {
      id: Date.now(), // simple unique ID
      ...form,
    };

    try {
      await fetch("http://127.0.0.1:8000/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(newJob),
      });

      onJobCreated(newJob); // update UI immediately

      // reset form
      setForm({
        title: "",
        company: "",
        location: "",
        stage: "",
        activity_date: "",
        user_email: "test@gmail.com",
      });
    } catch (err) {
      console.error(err);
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
    </form>
  );
}