import { useState } from "react";
import { Link } from "react-router-dom";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [resetToken, setResetToken] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");

    try {
      const res = await fetch("http://127.0.0.1:8000/forgot-password", {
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
    <div style={{ marginTop: "40px", padding: "40px" }}>
      <h2>Forgot Password</h2>

      <form onSubmit={handleSubmit}>
        <input
          type="email"
          placeholder="Enter your email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={{ display: "block", marginBottom: "10px" }}
        />
        <button type="submit">Request Reset</button>
      </form>

      {message && <p>{message}</p>}

      {resetToken && (
        <div>
          <p><strong>Reset Token:</strong></p>
          <textarea
            readOnly
            value={resetToken}
            style={{ width: "100%", height: "80px", marginBottom: "10px" }}
          />
          <Link to={`/reset-password?token=${resetToken}`}>
            Click here to reset your password
          </Link>
        </div>
      )}

      <p style={{ marginTop: "20px" }}>
        <Link to="/login">Back to Login</Link>
      </p>
    </div>
  );
}
