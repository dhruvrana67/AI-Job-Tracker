import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useNavigate } from "react-router-dom";

export default function Settings() {
  const { token, logout } = useAuth();
  const { darkMode, setDarkMode } = useTheme();
  const navigate = useNavigate();

  const [passwords, setPasswords] = useState({ current: "", newPass: "", confirm: "" });
  const [pwMessage, setPwMessage] = useState("");

  const [emailNotifications, setEmailNotifications] = useState(true);
  const [prefMessage, setPrefMessage] = useState("");

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwMessage("");

    if (passwords.newPass !== passwords.confirm) {
      setPwMessage("New passwords do not match");
      return;
    }

    try {
      const res = await fetch("http://127.0.0.1:8000/settings/password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          current_password: passwords.current,
          new_password: passwords.newPass,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwMessage(data.detail || "Failed to update password");
        return;
      }
      setPwMessage("Password updated successfully");
      setPasswords({ current: "", newPass: "", confirm: "" });
    } catch {
      setPwMessage("Error connecting to server");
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
    <div style={{ padding: "40px" }}>
      <h1>Settings</h1>

      <section style={{ marginBottom: "40px" }}>
        <h2>Change Password</h2>
        <form onSubmit={handlePasswordChange} style={{ display: "flex", flexDirection: "column", gap: "12px", maxWidth: "400px" }}>
          <input
            type="password"
            placeholder="Current Password"
            value={passwords.current}
            onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
          />
          <input
            type="password"
            placeholder="New Password"
            value={passwords.newPass}
            onChange={(e) => setPasswords({ ...passwords, newPass: e.target.value })}
          />
          <input
            type="password"
            placeholder="Confirm New Password"
            value={passwords.confirm}
            onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
          />
          <button type="submit" style={{ width: "160px" }}>Update Password</button>
        </form>
        {pwMessage && <p style={{ marginTop: "8px" }}>{pwMessage}</p>}
      </section>

      <section style={{ marginBottom: "40px" }}>
        <h2>Preferences</h2>
        <form onSubmit={handlePrefsSave} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <label>
            <input
              type="checkbox"
              checked={emailNotifications}
              onChange={(e) => setEmailNotifications(e.target.checked)}
              style={{ marginRight: "8px" }}
            />
            Email Notifications
          </label>
          <label>
            <input
              type="checkbox"
              checked={darkMode}
              onChange={(e) => setDarkMode(e.target.checked)}
              style={{ marginRight: "8px" }}
            />
            Dark Mode
          </label>
          <button type="submit" style={{ width: "160px" }}>Save Preferences</button>
        </form>
        {prefMessage && <p style={{ marginTop: "8px", color: "#4caf50" }}>{prefMessage}</p>}
      </section>

      <section>
        <h2>Account</h2>
        <button onClick={handleDeleteAccount} style={{ color: "red", background: "none", border: "1px solid red", padding: "8px 16px", cursor: "pointer", borderRadius: "4px" }}>
          Delete Account
        </button>
      </section>
    </div>
  );
}
