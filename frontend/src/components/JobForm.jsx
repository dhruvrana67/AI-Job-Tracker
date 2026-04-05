import { useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function JobForm({ onJobCreated }) {
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("");
  const [salary, setSalary] = useState("");
  const { token } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    await fetch("http://127.0.0.1:8000/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ title, company, location, salary, stage: "Applied", activity_date: new Date().toISOString().split('T')[0] }),
    });
    onJobCreated();
    setTitle(""); setCompany(""); setLocation(""); setSalary("");
  };

  return (
    <form onSubmit={handleSubmit} className="card form-group">
      <h3>Add a Job</h3>
      <input placeholder="Job Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      <input placeholder="Company" value={company} onChange={(e) => setCompany(e.target.value)} required />
      <input placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} />
      <input placeholder="Salary (Optional)" value={salary} onChange={(e) => setSalary(e.target.value)} />
      <button type="submit">Add Job</button>
    </form>
  );
}