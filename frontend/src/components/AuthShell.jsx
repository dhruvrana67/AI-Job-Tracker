export default function AuthShell({ title, subtitle, headerContent, children }) {
  return (
    <div className="auth-page">
      <div className="card auth-card">
        {headerContent}
        <div className="auth-header-copy">
          <h1 style={{ marginBottom: "4px" }}>{title}</h1>
          {subtitle && <p className="page-subtitle">{subtitle}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}
