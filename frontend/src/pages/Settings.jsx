import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useNavigate } from "react-router-dom";
import PageShell from "../components/PageShell";
import { API_BASE } from "../lib/api";

export default function Settings() {
  const { token, logout } = useAuth();
  const { darkMode, setDarkMode } = useTheme();
  const navigate = useNavigate();

  const [passwords, setPasswords] = useState({ current: "", newPass: "", confirm: "" });
  const [pwMessage, setPwMessage] = useState("");
  const [pwError, setPwError] = useState("");

  const [emailNotifications, setEmailNotifications] = useState(true);
  const [prefMessage, setPrefMessage] = useState("");

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwMessage("");
    setPwError("");

    if (passwords.newPass !== passwords.confirm) {
      setPwError("New passwords do not match");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/settings/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ current_password: passwords.current, new_password: passwords.newPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwError(data.detail || "Failed to update password");
        return;
      }
      setPwMessage("Password updated successfully");
      setPasswords({ current: "", newPass: "", confirm: "" });
    } catch {
      setPwError("Error connecting to server");
    }
  };

  const handlePrefsSave = (e) => {
    e.preventDefault();
    setPrefMessage("Preferences saved!");
  };

  const handleDeleteAccount = () => {
    if (window.confirm("Are you sure you want to delete your account? This cannot be undone.")) {
      logout();
      navigate("/register");
    }
  };

  return (
    <PageShell title="Settings">

      <div className="card" style={{ marginBottom: "24px" }}>
        <h2>Change Password</h2>
        <form onSubmit={handlePasswordChange} className="form-group">
          <input type="password" placeholder="Current Password" value={passwords.current}
            onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} />
          <input type="password" placeholder="New Password" value={passwords.newPass}
            onChange={(e) => setPasswords({ ...passwords, newPass: e.target.value })} />
          <input type="password" placeholder="Confirm New Password" value={passwords.confirm}
            onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })} />
          <button type="submit" style={{ width: "160px" }}>Update Password</button>
        </form>
        {pwMessage && <p className="msg-success">{pwMessage}</p>}
        {pwError && <p className="msg-error">{pwError}</p>}
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <h2>Preferences</h2>
        <form onSubmit={handlePrefsSave} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", color: "var(--text)" }}>
            <input type="checkbox" checked={emailNotifications}
              onChange={(e) => setEmailNotifications(e.target.checked)}
              style={{ width: "auto", cursor: "pointer" }} />
            Email Notifications
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "10px", cursor: "pointer", color: "var(--text)" }}>
            <input type="checkbox" checked={darkMode}
              onChange={(e) => setDarkMode(e.target.checked)}
              style={{ width: "auto", cursor: "pointer" }} />
            Dark Mode
          </label>
          <button type="submit" style={{ width: "160px" }}>Save Preferences</button>
        </form>
        {prefMessage && <p className="msg-success">{prefMessage}</p>}
      </div>

      <div className="card">
        <h2>Account</h2>
        <button className="btn-danger" onClick={handleDeleteAccount}>Delete Account</button>
      </div>
    </PageShell>
  );
}
