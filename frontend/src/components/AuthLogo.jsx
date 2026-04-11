import lightLogo from "../assets/jobtracker-logo.png";
import darkLogo from "../assets/jobtracker-navbar-logo.png";

export default function AuthLogo() {
  return (
    <div className="auth-logo-wrap">
      <img
        src={lightLogo}
        alt="JobTracker"
        className="auth-logo auth-logo-light"
      />
      <img
        src={darkLogo}
        alt="JobTracker"
        className="auth-logo auth-logo-dark"
      />
    </div>
  );
}
