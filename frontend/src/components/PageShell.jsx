export default function PageShell({
  title,
  subtitle,
  children,
  maxWidth,
  centeredHeader = true,
}) {
  return (
    <div className="page" style={maxWidth ? { maxWidth } : undefined}>
      {title && <h1 style={centeredHeader ? { textAlign: "center" } : undefined}>{title}</h1>}
      {subtitle && (
        <p
          className="page-subtitle"
          style={centeredHeader ? { textAlign: "center", maxWidth: "760px", marginInline: "auto" } : undefined}
        >
          {subtitle}
        </p>
      )}
      {children}
    </div>
  );
}
