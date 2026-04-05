import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function JobDetail() {
  const { id } = useParams();
  const { token } = useAuth();
  const [job, setJob] = useState(null);

  useEffect(() => {
    fetch(`http://127.0.0.1:8000/jobs/${id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(res => res.json()).then(setJob);
  }, [id, token]);

  const handleUpdate = async () => {
    await fetch(`http://127.0.0.1:8000/jobs/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(job),
    });
  };

  if (!job) return <p>Loading...</p>;

  return (
    <div className="page">
      <h1>Edit Job Details</h1>
      <div className="card form-group">
        <label>Salary</label>
        <input type="text" value={job.salary || ""} onChange={(e) => setJob({...job, salary: e.target.value})} placeholder="e.g. $120k" />
        <button onClick={handleUpdate}>Save Changes</button>
      </div>
    </div>
  );
}