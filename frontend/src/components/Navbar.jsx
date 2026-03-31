import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Navbar() {
  const { logout, token } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await fetch("http://127.0.0.1:8000/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // proceed with local logout even if server call fails
    }
    logout();
    navigate("/login");
  };

  return (
    <nav style={{
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      padding: "12px 40px",
      background: "#1a1a2e",
      borderBottom: "1px solid #333",
    }}>
      <div style={{ display: "flex", gap: "24px", alignItems: "center" }}>
        <Link to="/" style={{ color: "#fff", textDecoration: "none", fontWeight: "bold", fontSize: "18px" }}>
          JobTracker
        </Link>
        <Link to="/" style={{ color: "#ccc", textDecoration: "none" }}>Dashboard</Link>
        <Link to="/browse" style={{ color: "#ccc", textDecoration: "none" }}>Browse Jobs</Link>
        <Link to="/profile" style={{ color: "#ccc", textDecoration: "none" }}>Profile</Link>
        <Link to="/settings" style={{ color: "#ccc", textDecoration: "none" }}>Settings</Link>
      </div>
      <button
        onClick={handleLogout}
        style={{
          background: "none",
          border: "1px solid #ccc",
          color: "#ccc",
          padding: "6px 16px",
          cursor: "pointer",
          borderRadius: "4px",
        }}
      >
        Logout
      </button>
    </nav>
  );
}
