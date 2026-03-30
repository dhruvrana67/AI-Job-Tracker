import { Link } from "react-router-dom";

export default function JobCard({ job }) {
  return (
    <Link
      to={`/job/${job.id}`}
      style={{
        textDecoration: "none",
        color: "white",
      }}
    >
      <div
        style={{
          background: "#1e1e2f",
          padding: "20px",
          borderRadius: "12px",
          marginBottom: "20px",
          transition: "0.2s",
        }}
      >
        <h2>{job.title}</h2>
        <p>{job.company}</p>
        <p style={{ opacity: 0.7 }}>{job.location}</p>
      </div>
    </Link>
  );
}