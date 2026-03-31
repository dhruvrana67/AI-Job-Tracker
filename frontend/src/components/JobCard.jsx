import { Link } from "react-router-dom";

export default function JobCard({ job }) {
  return (
    <Link to={`/job/${job.id}`} style={{ textDecoration: "none" }}>
      <div className="job-card">
        <div>
          <div className="job-card-title">{job.title}</div>
          <div className="job-card-sub">{job.company} &mdash; {job.location}</div>
          <span className="job-card-badge">{job.stage}</span>
        </div>
        <div style={{ fontSize: "12px", color: "var(--text-muted)", textAlign: "right" }}>
          {job.activity_date}
        </div>
      </div>
    </Link>
  );
}
