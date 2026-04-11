import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import AuthShell from "../components/AuthShell";
import AuthLogo from "../components/AuthLogo";

const API_BASE = "http://127.0.0.1:8000"; 

export default function Register() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage("");
    setIsLoading(true);

    try {
      const res = await fetch(`${API_BASE}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessage(data.detail || "Registration failed");
        return;
      }

      // Log in immediately if the backend provides a token
      if (data.access_token) {
        login(data.access_token);
        navigate("/", { replace: true });
      } else {
        setMessage("Account created! Redirecting to login...");
        setTimeout(() => navigate("/login"), 1500);
      }
    } catch {
      setMessage("Error connecting to server");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthShell
      title="Register"
      subtitle="Join us to start tracking your applications"
      headerContent={<AuthLogo />}
    >
        <form onSubmit={handleSubmit} className="form-group">
          <input
            type="email"
            placeholder="Email"
            value={email}
            disabled={isLoading}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            placeholder="Password"
            value={password}
            disabled={isLoading}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" disabled={isLoading}>
            {isLoading ? "Registering..." : "Sign Up"}
          </button>
        </form>

        {message && (
          <p className="msg-error" style={{ marginTop: "16px" }}>
            {message}
          </p>
        )}

        <p style={{ marginTop: "16px", fontSize: "14px", color: "var(--text-muted)" }}>
          Already have an account? <Link to="/login">Login</Link>
        </p>
    </AuthShell>
  );
}
