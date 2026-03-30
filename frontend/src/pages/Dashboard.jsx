import JobList from "../components/JobList";
import JobForm from "../components/JobForm";
import { useState } from "react";

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);

  const handleNewJob = () => {
    setRefresh(!refresh);
  };

  return (
    <div style={{ padding: "40px" }}>
      <h1>Dashboard / Job Board</h1>

      {/* 🔥 FORM */}
      <JobForm onJobCreated={handleNewJob} />

      {/* 🔥 JOB LIST */}
      <JobList refresh={refresh} />
    </div>
  );
}