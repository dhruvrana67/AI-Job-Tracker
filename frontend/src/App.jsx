import { Routes, Route } from "react-router-dom";

import Dashboard from "./pages/Dashboard";
import JobDetail from "./pages/JobDetail";
import Documents from "./pages/Documents";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";

function App() {
  return (
    <div style={{ color: "white", padding: "40px" }}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/job/:id" element={<JobDetail />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Settings />} />
      </Routes>
    </div>
  );
}

export default App;