import { useState } from "react";
import { Link } from "react-router-dom";
import AuthShell from "../components/AuthShell";
import AuthLogo from "../components/AuthLogo";
import { API_BASE } from "../lib/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [resetToken, setResetToken] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    try {
      const res = await fetch(`${API_BASE}/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessage(data.detail || "Error requesting reset");
        return;
      }

      setResetToken(data.reset_token);
      setMessage("Reset token generated. Copy the token below to reset your password.");
    } catch {
      setMessage("Error connecting to server");
    }
  };

  return (
    <AuthShell
      title="Forgot Password"
      subtitle="Request a reset token for your account"
      headerContent={<AuthLogo />}
    >

      <form onSubmit={handleSubmit} className="form-group">
        <input
          type="email"
          placeholder="Enter your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit">Request Reset</button>
      </form>

      {message && <p className={resetToken ? "msg-success" : "msg-error"}>{message}</p>}

      {resetToken && (
        <div style={{ marginTop: "16px" }}>
          <p><strong>Reset Token:</strong></p>
          <textarea
            readOnly
            value={resetToken}
            style={{ width: "100%", height: "80px", marginBottom: "10px", marginTop: "8px" }}
          />
          <Link to={`/reset-password?token=${resetToken}`}>
            Click here to reset your password
          </Link>
        </div>
      )}

      <p style={{ marginTop: "20px" }}>
        <Link to="/login">Back to Login</Link>
      </p>
    </AuthShell>
  );
}
