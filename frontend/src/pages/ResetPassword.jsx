import { useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import AuthLogo from "../components/AuthLogo";
import { API_BASE } from "../lib/api";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const navigate = useNavigate();
  const token = searchParams.get("token") || "";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    try {
      const res = await fetch(`${API_BASE}/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessage(data.detail || "Reset failed");
        return;
      }

      setMessage(data.message);
      setTimeout(() => navigate("/login"), 1500);
    } catch {
      setMessage("Error connecting to server");
    }
  };

  return (
    <AuthShell
      title="Reset Password"
      subtitle="Enter a new password to finish the reset flow"
      headerContent={<AuthLogo />}
    >

      <form onSubmit={handleSubmit} className="form-group">
        <input
          type="password"
          placeholder="Enter new password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit">Reset Password</button>
      </form>

      {message && <p className="msg-info">{message}</p>}

      <p style={{ marginTop: "20px" }}>
        <Link to="/login">Back to Login</Link>
      </p>
    </AuthShell>
  );
}
