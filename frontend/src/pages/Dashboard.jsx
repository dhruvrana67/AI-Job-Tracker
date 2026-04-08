import JobList from "../components/JobList";
import JobForm from "../components/JobForm";
import { useState } from "react";
import PageShell from "../components/PageShell";

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);

  return (
    <PageShell title="My Jobs">
      <JobForm onJobCreated={() => setRefresh(!refresh)} />
      <JobList refresh={refresh} />
    </PageShell>
  );
}
