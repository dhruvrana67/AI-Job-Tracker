import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";

const BASELINE_FIELDS = ["name", "bio", "location", "phone", "linkedin"];

export default function Profile() {
  const { token, email } = useAuth();
  const [profile, setProfile] = useState({ name: "", bio: "", location: "", phone: "", linkedin: "" });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch("http://127.0.0.1:8000/profile", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => { if (data && Object.keys(data).length) setProfile((p) => ({ ...p, ...data })); })
      .catch(() => {});
  }, [token]);

  const filledFields = BASELINE_FIELDS.filter((f) => (profile[f] || "").trim() !== "");
  const completion = Math.round((filledFields.length / BASELINE_FIELDS.length) * 100);

  const handleChange = (e) => {
    setSaved(false);
    setProfile({ ...profile, [e.target.name]: e.target.value });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    await fetch("http://127.0.0.1:8000/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(profile),
    });
    setSaved(true);
  };

  return (
    <div className="page">
      <h1>Profile</h1>
      {email && (
        <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "16px" }}>
          Logged in as <strong style={{ color: "var(--text-strong)" }}>{email}</strong>
        </p>
      )}

      <div style={{ marginBottom: "24px" }}>
        <p style={{ marginBottom: "8px", fontSize: "14px" }}>
          Profile completion: <strong style={{ color: "var(--text-strong)" }}>{completion}%</strong>
          <span style={{ color: "var(--text-muted)" }}> ({filledFields.length}/{BASELINE_FIELDS.length} fields)</span>
        </p>
        <div className="progress-track">
          <div className={`progress-fill${completion === 100 ? " complete" : ""}`} style={{ width: `${completion}%` }} />
        </div>
      </div>

      <div className="card">
        <form onSubmit={handleSave} className="form-group">
          <input name="name" placeholder="Full Name" value={profile.name} onChange={handleChange} />
          <input name="bio" placeholder="Bio" value={profile.bio} onChange={handleChange} />
          <input name="location" placeholder="Location" value={profile.location} onChange={handleChange} />
          <input name="phone" placeholder="Phone" value={profile.phone} onChange={handleChange} />
          <input name="linkedin" placeholder="LinkedIn URL" value={profile.linkedin} onChange={handleChange} />
          <button type="submit" style={{ width: "140px" }}>Save Profile</button>
        </form>
        {saved && <p className="msg-success">Profile saved!</p>}
      </div>
    </div>
  );
}
