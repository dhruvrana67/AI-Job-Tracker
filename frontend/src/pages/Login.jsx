import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthShell from "../components/AuthShell";
import AuthLogo from "../components/AuthLogo";
import { API_BASE } from "../lib/api";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!email || !password) {
      setError("Please fill all fields");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.detail || "Login failed");
        return;
      }

      login(data.access_token);
      navigate("/", { replace: true });
    } catch {
      setError("Error connecting to server");
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to your account"
      headerContent={<AuthLogo />}
    >
        <form onSubmit={handleSubmit} className="form-group">
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="submit">Sign In</button>
        </form>

        {error && <p className="msg-error">{error}</p>}

        <p style={{ marginTop: "16px", fontSize: "14px", color: "var(--text-muted)" }}>
          Don&apos;t have an account? <Link to="/register">Register</Link>
        </p>
        <p style={{ marginTop: "8px", fontSize: "14px" }}>
          <Link to="/forgot-password">Forgot password?</Link>
        </p>
    </AuthShell>
  );
}
