import { useState } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";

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
      const res = await fetch("http://127.0.0.1:8000/reset-password", {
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
    <div style={{ marginTop: "40px", padding: "40px" }}>
      <h2>Reset Password</h2>

      <form onSubmit={handleSubmit}>
        <input
          type="password"
          placeholder="Enter new password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{ display: "block", marginBottom: "10px" }}
        />
        <button type="submit">Reset Password</button>
      </form>

      {message && <p>{message}</p>}

      <p style={{ marginTop: "20px" }}>
        <Link to="/login">Back to Login</Link>
      </p>
    </div>
  );
}
