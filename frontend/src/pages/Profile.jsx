import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";

const EMPTY_EXPERIENCE = {
  title: "",
  company: "",
  location: "",
  start_date: "",
  end_date: "",
  description: "",
  is_current: false,
};

const EMPTY_PROFILE = {
  name: "",
  bio: "",
  location: "",
  phone: "",
  linkedin: "",
  experiences: [],
};

const BASELINE_FIELDS = ["name", "bio", "location", "phone", "linkedin"];

function formatExperienceDate(dateValue) {
  if (!dateValue) {
    return "";
  }

  const parsedDate = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    return dateValue;
  }

  return parsedDate.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function normalizeExperience(experience = {}) {
  return {
    ...EMPTY_EXPERIENCE,
    ...experience,
    is_current: Boolean(experience.is_current),
    end_date: experience.is_current ? "" : (experience.end_date || ""),
  };
}

export default function Profile() {
  const { token, email } = useAuth();
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [saved, setSaved] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);
  const [experienceDraft, setExperienceDraft] = useState(EMPTY_EXPERIENCE);

  useEffect(() => {
    fetch("http://127.0.0.1:8000/profile", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data && Object.keys(data).length) {
          setProfile({
            ...EMPTY_PROFILE,
            ...data,
            experiences: Array.isArray(data.experiences) ? data.experiences.map(normalizeExperience) : [],
          });
        }
      })
      .catch(() => {});
  }, [token]);

  const filledFields = BASELINE_FIELDS.filter((field) => (profile[field] || "").trim() !== "");
  const completion = Math.round((filledFields.length / BASELINE_FIELDS.length) * 100);

  const handleChange = (e) => {
    setSaved(false);
    setProfile((currentProfile) => ({ ...currentProfile, [e.target.name]: e.target.value }));
  };

  const handleExperienceDraftChange = (e) => {
    setSaved(false);
    const { name, value, checked } = e.target;

    setExperienceDraft((currentDraft) => {
      if (name === "is_current") {
        return {
          ...currentDraft,
          is_current: checked,
          end_date: checked ? "" : currentDraft.end_date,
        };
      }

      return {
        ...currentDraft,
        [name]: value,
      };
    });
  };

  const resetExperienceEditor = () => {
    setEditingIndex(null);
    setExperienceDraft(EMPTY_EXPERIENCE);
  };

  const handleEditExperience = (index) => {
    setEditingIndex(index);
    setExperienceDraft(normalizeExperience(profile.experiences[index]));
  };

  const handleDeleteExperience = (index) => {
    setSaved(false);
    setProfile((currentProfile) => ({
      ...currentProfile,
      experiences: currentProfile.experiences.filter((_, experienceIndex) => experienceIndex !== index),
    }));

    if (editingIndex === index) {
      resetExperienceEditor();
    } else if (editingIndex !== null && editingIndex > index) {
      setEditingIndex((currentIndex) => currentIndex - 1);
    }
  };

  const handleExperienceSubmit = (e) => {
    e.preventDefault();

    if (!experienceDraft.title.trim() || !experienceDraft.company.trim()) {
      return;
    }

    setSaved(false);
    setProfile((currentProfile) => {
      const nextExperiences = [...currentProfile.experiences];

      if (editingIndex !== null) {
        nextExperiences[editingIndex] = normalizeExperience(experienceDraft);
      } else {
        nextExperiences.push(normalizeExperience(experienceDraft));
      }

      return { ...currentProfile, experiences: nextExperiences };
    });

    resetExperienceEditor();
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

      <div className="card" style={{ marginBottom: "24px" }}>
        <form onSubmit={handleSave} className="form-group" style={{ maxWidth: "100%" }}>
          <input name="name" placeholder="Full Name" value={profile.name} onChange={handleChange} />
          <input name="bio" placeholder="Bio" value={profile.bio} onChange={handleChange} />
          <input name="location" placeholder="Location" value={profile.location} onChange={handleChange} />
          <input name="phone" placeholder="Phone" value={profile.phone} onChange={handleChange} />
          <input name="linkedin" placeholder="LinkedIn URL" value={profile.linkedin} onChange={handleChange} />

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "8px", gap: "12px", flexWrap: "wrap" }}>
            <span style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              {profile.experiences.length} experience{profile.experiences.length === 1 ? "" : "s"} ready to save
            </span>
            <button type="submit" style={{ width: "140px" }}>Save Profile</button>
          </div>
        </form>
        {saved && <p className="msg-success">Profile saved!</p>}
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <div style={{ marginBottom: "16px" }}>
          <h2 style={{ marginBottom: "4px" }}>Experience</h2>
          <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            Add, edit, and remove your work history before saving the profile.
          </p>
        </div>

        <form onSubmit={handleExperienceSubmit} className="form-group" style={{ maxWidth: "100%", marginBottom: "20px" }}>
          <div className="experience-grid">
            <input
              name="title"
              placeholder="Job Title"
              value={experienceDraft.title}
              onChange={handleExperienceDraftChange}
            />
            <input
              name="company"
              placeholder="Company"
              value={experienceDraft.company}
              onChange={handleExperienceDraftChange}
            />
            <input
              name="location"
              placeholder="Location"
              value={experienceDraft.location}
              onChange={handleExperienceDraftChange}
            />
            <input
              name="start_date"
              type="date"
              value={experienceDraft.start_date}
              onChange={handleExperienceDraftChange}
            />
            <input
              name="end_date"
              type="date"
              value={experienceDraft.end_date}
              onChange={handleExperienceDraftChange}
              disabled={experienceDraft.is_current}
            />
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", color: "var(--text-strong)" }}>
            <input
              name="is_current"
              type="checkbox"
              checked={experienceDraft.is_current}
              onChange={handleExperienceDraftChange}
              style={{ width: "auto" }}
            />
            I currently work here
          </label>

          <textarea
            name="description"
            placeholder="What did you work on?"
            rows="4"
            value={experienceDraft.description}
            onChange={handleExperienceDraftChange}
          />

          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button type="submit">
              {editingIndex !== null ? "Update Experience" : "Add Experience"}
            </button>
            {editingIndex !== null && (
              <button type="button" className="btn-secondary" onClick={resetExperienceEditor}>
                Cancel Edit
              </button>
            )}
          </div>
        </form>

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {profile.experiences.length === 0 && (
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              No experience entries yet.
            </p>
          )}

          {profile.experiences.map((experience, index) => (
            <div key={`${experience.title}-${experience.company}-${index}`} className="experience-card">
              <div style={{ flex: 1 }}>
                <h3 style={{ marginBottom: "4px" }}>{experience.title || "Untitled Role"}</h3>
                <p style={{ color: "var(--text-strong)", fontSize: "14px", marginBottom: "4px" }}>
                  {experience.company || "Unknown Company"}
                </p>
                {(experience.start_date || experience.end_date || experience.is_current) && (
                  <p style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "4px" }}>
                    {formatExperienceDate(experience.start_date) || "Start"} - {experience.is_current ? "Present" : (formatExperienceDate(experience.end_date) || "Present")}
                  </p>
                )}
                {experience.location && (
                  <p style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "8px" }}>
                    {experience.location}
                  </p>
                )}
                {experience.description && (
                  <p style={{ fontSize: "14px", whiteSpace: "pre-wrap" }}>{experience.description}</p>
                )}
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button type="button" className="btn-secondary" onClick={() => handleEditExperience(index)}>
                  Edit
                </button>
                <button type="button" className="btn-danger" onClick={() => handleDeleteExperience(index)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
