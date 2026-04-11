import { useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function JobForm({ onJobCreated }) {
  const { token } = useAuth(); // FIXED: Removed unused 'logout'
  const [form, setForm] = useState({
    title: "",
    company: "",
    location: "",
    stage: "Saved",
    activity_date: "",
    response_status: "",
    response_date: "",
    stage: "", 
    activity_date: "", // Keeps the mm/dd/yyyy placeholder
  });
  const [error, setError] = useState("");

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!form.stage) {
      setError("Please select a job stage");
      return;
    }

    try {
      const res = await fetch("http://127.0.0.1:8000/jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.detail || "Failed to add job");
        return;
      }

      onJobCreated(newJob);
      onJobCreated(data.job);
      setForm({
        title: "",
        company: "",
        location: "",
        stage: "Saved",
        activity_date: "",
        response_status: "",
        response_date: "",
      });
    } catch (err) {
      console.error(err);
      setError("Error connecting to server");
        stage: "",
        activity_date: "",
      });
    } catch {
      setError("Error connecting to server. Is the backend running?");
    }
  };

  const inputStyle = {
    padding: "10px",
    borderRadius: "4px",
    border: "1px solid #2d3748",
    backgroundColor: "#1a2233",
    color: "#ffffff",
    fontSize: "14px",
    outline: "none",
    width: "100%",
  };

  return (
    <div className="card" style={{ marginBottom: "24px" }}>
      <h2 style={{ marginBottom: "16px", textAlign: "center" }}>Add a Job</h2>
      <form
        onSubmit={handleSubmit}
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "10px",
        }}
      >
        <input name="title" placeholder="Job Title" value={form.title} onChange={handleChange} />
        <input name="company" placeholder="Company" value={form.company} onChange={handleChange} />
        <input name="location" placeholder="Location" value={form.location} onChange={handleChange} />
        <select name="stage" value={form.stage} onChange={handleChange}>
      <form 
        onSubmit={handleSubmit} 
        style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}
      >
        <input 
          name="title" 
          placeholder="Job Title" 
          value={form.title} 
          onChange={handleChange} 
          style={inputStyle}
          required 
        />
        <input 
          name="company" 
          placeholder="Company" 
          value={form.company} 
          onChange={handleChange} 
          style={inputStyle}
          required 
        />
        <input 
          name="location" 
          placeholder="Location" 
          value={form.location} 
          onChange={handleChange} 
          style={inputStyle}
        />
        
        <select 
          name="stage" 
          value={form.stage} 
          onChange={handleChange}
          required
          style={{ 
            ...inputStyle,
            color: form.stage === "" ? "rgba(255, 255, 255, 0.5)" : "#ffffff",
            cursor: "pointer"
          }}
        >
          <option value="" disabled hidden>Select Stage (Applied, Interview...)</option>
          <option value="Saved">Saved</option>
          <option value="Applied">Applied</option>
          <option value="Interviewing">Interviewing</option>
          <option value="Offer">Offer</option>
          <option value="Rejected">Rejected</option>
        </select>
        <input name="activity_date" type="date" value={form.activity_date} onChange={handleChange} />
        <button type="submit">Add Job</button>

        <input 
          name="activity_date" 
          type="date" 
          value={form.activity_date} 
          onChange={handleChange} 
          style={inputStyle}
          required 
        />
        
        <button type="submit" className="btn-primary" style={{ padding: "10px" }}>
          Add Job
        </button>
      </form>
      
      {error && (
        <p className="msg-error" style={{ marginTop: "12px", textAlign: "center", color: "#fc8181" }}>
          {error}
        </p>
      )}
    </div>
  );
}