export default function PageShell({ title, subtitle, children, maxWidth }) {
  return (
    <div className="page" style={maxWidth ? { maxWidth } : undefined}>
      {title && <h1>{title}</h1>}
      {subtitle && (
        <p className="page-subtitle">
          {subtitle}
        </p>
      )}
      {children}
    </div>
  );
}
