import JobList from "../components/JobList";

export default function Dashboard() {
  return (
    <div>
      <h1 style={{ marginBottom: "20px" }}>
        Dashboard / Job Board
      </h1>

      <JobList />
    </div>
  );
}