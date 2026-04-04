import { useState /*, useEffect */ } from "react"; // Commented out unused useEffect
// import { useAuth } from "../context/AuthContext"; // Commented out unused import

export default function BrowseJobs() {
  // const { token } = useAuth(); // Commented out unused token
  
  // 1. Initialize with MOCK POSTINGS so .map() never fails
  const [postings /*, setPostings */] = useState([
    {
      id: 101,
      title: "Fullstack Developer",
      company: "Stark Industries",
      location: "New York, NY",
      description: "Help us build the next generation of arc reactor interfaces.",
      salary_range: "$120k - $160k",
      job_type: "Full-time"
    },
    {
      id: 102,
      title: "Frontend Intern",
      company: "Wayne Enterprises",
      location: "Gotham",
      description: "Maintain and optimize the Bat-Computer dashboard.",
      salary_range: "$40/hr",
      job_type: "Internship"
    },
    {
      id: 103,
      title: "UI/UX Designer",
      company: "Hogwarts IT",
      location: "Remote",
      description: "Modernizing the Marauder's Map for mobile devices.",
      salary_range: "50 Galleons/hr",
      job_type: "Contract"
    }
  ]);

  const [applied, setApplied] = useState({});
  // const [error, setError] = useState(""); // Commented out unused error state

  // 2. DISABLE THE FETCH logic
  /*
  useEffect(() => {
    fetch("http://127.0.0.1:8000/postings", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setPostings(data))
      .catch(() => setError("Failed to load job postings"));
  }, [token]);
  */

  // 3. MOCK APPLY logic (No network call)
  const handleApply = (posting) => {
    console.log("Mock Apply to:", posting.title);
    setApplied((prev) => ({ ...prev, [posting.id]: true }));
  };

  return (
    <div className="page">
      <h1>Browse Jobs <span style={{ fontSize: '0.5em', color: 'orange' }}>(MOCK MODE)</span></h1>
      <p style={{ color: "var(--text-muted)", marginBottom: "24px", fontSize: "14px" }}>
        Click Apply to add a posting to your job tracker.
      </p> 

      {/* {error && <p className="msg-error">{error}</p>} */}

      <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
        {postings.map((posting) => (
          <div key={posting.id} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontWeight: 600, color: "var(--text-strong)", fontSize: "15px" }}>{posting.title}</div>
              <div style={{ color: "var(--text-muted)", fontSize: "13px", margin: "2px 0 6px" }}>
                {posting.company} &mdash; {posting.location}
              </div>
              <p style={{ fontSize: "14px", color: "var(--text)", marginBottom: "6px" }}>{posting.description}</p>
              <span style={{ fontSize: "13px", color: "var(--success)", fontWeight: 500 }}>
                {posting.salary_range} &nbsp;&middot;&nbsp; {posting.job_type}
              </span>
            </div>
            <div style={{ marginLeft: "24px", minWidth: "90px", textAlign: "right" }}>
              {applied[posting.id] === true ? (
                <span style={{ color: "var(--success)", fontWeight: 600, fontSize: "14px" }}>Applied!</span>
              ) : (
                <button onClick={() => handleApply(posting)}>Apply</button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}