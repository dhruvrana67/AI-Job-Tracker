import { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import jobTrackerLogo from "../assets/jobtracker-logo.png";
import { API_BASE } from "../lib/api";

export default function Navbar() {
  const { logout, token } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const handlePointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [menuOpen]);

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
    setMenuOpen(false);
    navigate("/login");
  };

  const handleMenuNavigate = (path) => {
    setMenuOpen(false);
    navigate(path);
  };

  return (
    <nav className="navbar">
      <div className="navbar-links">
        <NavLink to="/" className="navbar-brand" aria-label="JobTracker home">
          <img src={jobTrackerLogo} alt="JobTracker" className="navbar-logo" />
        </NavLink>
        <NavLink to="/">Dashboard</NavLink>
        <NavLink to="/browse">Browse Jobs</NavLink>
        <NavLink to="/documents">Documents</NavLink>
        <NavLink to="/profile">Profile</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </div>
      <div className="navbar-account" ref={menuRef}>
        <button
          type="button"
          className="navbar-account-trigger"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="Open account menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg
            viewBox="0 0 24 24"
            aria-hidden="true"
            className="navbar-account-icon"
          >
            <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7" />
            <circle cx="12" cy="9" r="2.5" fill="currentColor" />
            <path
              d="M7.2 17.4c1.2-2.3 3-3.4 4.8-3.4s3.6 1.1 4.8 3.4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </button>

        {menuOpen ? (
          <div className="navbar-account-menu" role="menu" aria-label="Account menu">
            <button type="button" className="navbar-account-item" onClick={() => handleMenuNavigate("/profile")}>
              Profile
            </button>
            <button type="button" className="navbar-account-item" onClick={() => handleMenuNavigate("/settings")}>
              Settings
            </button>
            <button
              type="button"
              className="navbar-account-item navbar-account-item-danger"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        ) : null}
      </div>
    </nav>
  );
}
