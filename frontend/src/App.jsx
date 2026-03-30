import "./App.css";
import Register from "./Register";

function App() {
  return (
    <>
      {/* REQUIRED FOR TEST */}
      <div id="spacer">Spacer Fix</div>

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

        <div style={{ marginTop: "60px" }}>
          <Register />
        </div>
      </div>
    </>
  );
}

export default App;