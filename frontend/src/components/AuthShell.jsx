export default function AuthShell({ title, subtitle, children }) {
  return (
    <div className="auth-page">
      <div className="card auth-card">
        <h1 style={{ marginBottom: "4px" }}>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}
