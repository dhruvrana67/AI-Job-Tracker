import JobCard from "./JobCard";

const jobs = [
  { id: 1, title: "Software Engineer", company: "Google", location: "NYC" },
  { id: 2, title: "Frontend Developer", company: "Meta", location: "Remote" },
  { id: 3, title: "Backend Engineer", company: "Amazon", location: "Seattle" },
];

export default function JobList() {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "20px",
        maxWidth: "600px",
        margin: "0 auto",
      }}
    >
      {jobs.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}