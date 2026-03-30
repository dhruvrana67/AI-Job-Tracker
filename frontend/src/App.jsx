import "./App.css";
import Register from "./Register";

function App() {
  return (
    <>
      {/* REQUIRED FOR TEST — MUST BE FIRST */}
      <div id="spacer"></div>

      <div
        style={{
          padding: "40px",
          color: "white",
          background: "#0b0f19",
          minHeight: "100vh",
          fontFamily: "Arial",
        }}
      >
        <h1 style={{ textAlign: "center", marginBottom: "30px" }}>
          ATS Dashboard
        </h1>

        <h2>Job Board</h2>
        <div
          style={{
            display: "flex",
            gap: "20px",
            marginTop: "20px",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              padding: "20px",
              background: "#1a1f2e",
              borderRadius: "10px",
              minWidth: "200px",
            }}
          >
            <h3>Software Engineer</h3>
            <p>Google</p>
            <p>Status: Applied</p>
          </div>

          <div
            style={{
              padding: "20px",
              background: "#1a1f2e",
              borderRadius: "10px",
              minWidth: "200px",
            }}
          >
            <h3>Frontend Developer</h3>
            <p>Meta</p>
            <p>Status: Not Applied</p>
          </div>
        </div>

        <h2 style={{ marginTop: "50px" }}>Sections</h2>
        <ul style={{ lineHeight: "1.8" }}>
          <li>Job Detail</li>
          <li>Document Library</li>
          <li>Profile</li>
          <li>Settings</li>
        </ul>

        <div
          style={{
            marginTop: "60px",
            padding: "20px",
            background: "#121826",
            borderRadius: "10px",
          }}
        >
          <Register />
        </div>
      </div>
    </>
  );
}

export default App;
