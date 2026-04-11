import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import jobTrackerNavbarLogo from "../assets/jobtracker-navbar-logo.png";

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
    <nav className="navbar">
      <div className="navbar-links">
        <Link to="/" className="navbar-brand" aria-label="JobTracker home">
          <img src={jobTrackerNavbarLogo} alt="JobTracker" className="navbar-logo" />
        </Link>
        <Link to="/">Dashboard</Link>
        <Link to="/browse">Browse Jobs</Link>
        <Link to="/profile">Profile</Link>
        <Link to="/documents">Documents</Link>
        <Link to="/settings">Settings</Link>
      </div>
      <button onClick={handleLogout} className="navbar-logout">Logout</button>
    </nav>
  );
}
