import JobList from "../components/JobList";
import JobForm from "../components/JobForm";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";

export default function Dashboard() {
  const [refresh, setRefresh] = useState(false);
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleNewJob = () => {
    setRefresh(!refresh);
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div style={{ padding: "40px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>Dashboard / Job Board</h1>
        <button onClick={handleLogout}>Logout</button>
      </div>

      <JobForm onJobCreated={handleNewJob} />
      <JobList refresh={refresh} />
    </div>
  );
}