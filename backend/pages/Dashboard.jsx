import JobList from "../components/JobList";
import JobForm from "../components/JobForm";
import { useState } from "react";

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);

  return (
    <div className="page">
      <h1>My Jobs</h1>
      <JobForm onJobCreated={() => setRefresh(!refresh)} />
      <JobList refresh={refresh} />
    </div>
  );
}
