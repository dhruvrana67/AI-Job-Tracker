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
          border: "1px solid rgba(255,255,255,0.05)",
        }}
      >
        <h2 style={{ marginBottom: "5px" }}>{job.title}</h2>
        <p style={{ margin: "4px 0" }}>{job.company}</p>
        <p style={{ opacity: 0.7, marginBottom: "10px" }}>
          {job.location}
        </p>

        {/* 🔥 NEW FIELDS FROM BACKEND */}
        <p style={{ fontSize: "14px", margin: "2px 0" }}>
          <strong>Status:</strong> {job.stage}
        </p>
        <p style={{ fontSize: "14px", opacity: 0.7 }}>
          Last Activity: {job.activity_date}
        </p>
      </div>
    </Link>
  );
}