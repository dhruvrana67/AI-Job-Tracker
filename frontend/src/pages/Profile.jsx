import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";

const BASELINE_FIELDS = ["name", "bio", "location", "phone", "linkedin"];

export default function Profile() {
  const { token } = useAuth();
  const [profile, setProfile] = useState({
    name: "",
    bio: "",
    location: "",
    phone: "",
    linkedin: "",
  });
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
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profile),
    });
    setSaved(true);
  };

  return (
    <div style={{ padding: "40px" }}>
      <h1>Profile</h1>

      <div style={{ marginBottom: "24px" }}>
        <p style={{ marginBottom: "8px" }}>
          Profile completion: <strong>{completion}%</strong> ({filledFields.length}/{BASELINE_FIELDS.length} fields)
        </p>
        <div style={{ background: "#333", borderRadius: "8px", height: "12px", width: "300px" }}>
          <div
            style={{
              background: completion === 100 ? "#4caf50" : "#1976d2",
              width: `${completion}%`,
              height: "100%",
              borderRadius: "8px",
              transition: "width 0.3s",
            }}
          />
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "400px" }}>
        <input name="name" placeholder="Full Name" value={profile.name} onChange={handleChange} />
        <input name="bio" placeholder="Bio" value={profile.bio} onChange={handleChange} />
        <input name="location" placeholder="Location" value={profile.location} onChange={handleChange} />
        <input name="phone" placeholder="Phone" value={profile.phone} onChange={handleChange} />
        <input name="linkedin" placeholder="LinkedIn URL" value={profile.linkedin} onChange={handleChange} />
        <button type="submit" style={{ width: "120px" }}>Save Profile</button>
      </form>

      {saved && <p style={{ color: "#4caf50", marginTop: "12px" }}>Profile saved!</p>}
    </div>
  );
}
