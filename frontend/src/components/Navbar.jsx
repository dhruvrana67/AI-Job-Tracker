import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import jobTrackerNavbarLogo from "../assets/jobtracker-logo.png";
import { API_BASE } from "../lib/api";

export default function Navbar() {
  const { logout, token } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE}/logout`, {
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
    <nav className="navbar">
      <div className="navbar-links">
        <NavLink to="/" className="navbar-brand" aria-label="JobTracker home">
          <img src={jobTrackerNavbarLogo} alt="JobTracker" className="navbar-logo" />
        </NavLink>
        <NavLink to="/">Dashboard</NavLink>
        <NavLink to="/browse">Browse Jobs</NavLink>
        <NavLink to="/profile">Profile</NavLink>
        <NavLink to="/documents">Documents</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </div>
      <button type="button" onClick={handleLogout} className="navbar-logout">
        Logout
      </button>
    </nav>
  );
}
