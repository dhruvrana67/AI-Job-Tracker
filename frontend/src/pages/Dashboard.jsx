import JobList from "../components/JobList";
import JobForm from "../components/JobForm";
import { useState } from "react";
import PageShell from "../components/PageShell";

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);
  const [draftSearch, setDraftSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const handleSearch = (e) => {
    e.preventDefault();
    setSearchQuery(draftSearch.trim());
  };

  const handleClear = () => {
    setDraftSearch("");
    setSearchQuery("");
  };

  return (
<<<<<<< HEAD
    <PageShell title="My Jobs">
      <JobForm onJobCreated={() => setRefresh(!refresh)} />
      <JobList refresh={refresh} />
    </PageShell>
=======
    <div className="page">
      <h1>My Jobs</h1>

      <JobForm onJobCreated={() => setRefresh(!refresh)} />

      <div className="card" style={{ marginBottom: "24px" }}>
        <form
          onSubmit={handleSearch}
          style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}
        >
          <input
            type="text"
            placeholder="Search saved jobs by title, company, location, or stage"
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
            style={{ flex: "1 1 280px" }}
          />
          <button type="submit">Search</button>
          <button type="button" className="btn-secondary" onClick={handleClear}>
            Clear
          </button>
        </form>

        {searchQuery && (
          <p style={{ marginTop: "12px", color: "var(--text-muted)", fontSize: "14px" }}>
            Showing results for <strong>{searchQuery}</strong>
          </p>
        )}
      </div>

      <JobList refresh={refresh} query={searchQuery} />
    </div>
>>>>>>> e82fd39 (Add external jobs feed for internships and new grad)
  );
}