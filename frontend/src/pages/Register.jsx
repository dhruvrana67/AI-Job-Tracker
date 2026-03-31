import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const API_BASE = "http://127.0.0.1:8000";

export default function Register() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");
    setIsError(false);

    if (!email || !password) {
      setIsError(true);
      setMessage("Please fill all fields");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      let data;
      try {
        data = await res.json();
      } catch {
        data = { detail: "Server error (not JSON)" };
      }

      if (!res.ok) {
        setIsError(true);
        setMessage(data.detail || "Registration failed");
        return;
      }

      const loginRes = await fetch(`${API_BASE}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (loginRes.ok) {
        const loginData = await loginRes.json();
        login(loginData.access_token);
        navigate("/");
      } else {
        setMessage("Registered! Please log in.");
        setTimeout(() => navigate("/login"), 1000);
      }
    } catch (error) {
      console.error(error);
      setIsError(true);
      setMessage("Error connecting to server");
    }
  };

  return (
    <div style={{ minHeight: "100svh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg)" }}>
      <div className="card" style={{ width: "360px" }}>
        <h1 style={{ marginBottom: "4px" }}>Create account</h1>
        <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "24px" }}>Start tracking your job applications</p>

        <form onSubmit={handleSubmit} className="form-group">
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="submit">Sign Up</button>
        </form>

        {message && <p className={isError ? "msg-error" : "msg-success"}>{message}</p>}

        <p style={{ marginTop: "16px", fontSize: "14px", color: "var(--text-muted)" }}>
          Already have an account? <Link to="/login">Login</Link>
        </p>
      </div>
    </div>
  );
}
