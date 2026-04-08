import PageShell from "../components/PageShell";

export default function Documents() {
  return (
    <PageShell title="Document Library" subtitle="Keep your resumes, cover letters, and supporting files in one place.">
      <div className="card">
        <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
          Document management features can live here.
        </p>
      </div>
    </PageShell>
  );
}
