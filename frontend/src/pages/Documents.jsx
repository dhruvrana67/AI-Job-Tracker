import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageShell from "../components/PageShell";
import { useAuth } from "../context/AuthContext";

const EMPTY_MANUAL_CONTEXT = {
  job_title: "",
  company: "",
  location: "",
  description: "",
  requirements: "",
  additional_context: "",
};

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function ProfileReadiness({ profile }) {
  const stats = [
    { label: "Skills", value: profile.skills?.length || 0 },
    { label: "Experience", value: profile.experiences?.length || 0 },
    { label: "Education", value: profile.educations?.length || 0 },
  ];

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))",
        gap: "12px",
      }}
    >
      {stats.map((item) => (
        <div key={item.label} className="card" style={{ padding: "16px" }}>
          <div style={{ color: "var(--text-muted)", fontSize: "13px" }}>{item.label}</div>
          <div style={{ fontSize: "24px", fontWeight: 700, color: "var(--text-strong)" }}>{item.value}</div>
        </div>
      ))}
    </div>
  );
}

export default function Documents() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [documentType, setDocumentType] = useState("resume");
  const [jobs, setJobs] = useState([]);
  const [profile, setProfile] = useState({ skills: [], experiences: [], educations: [] });
  const [mode, setMode] = useState("tracked");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [manualContext, setManualContext] = useState(EMPTY_MANUAL_CONTEXT);
  const [draftText, setDraftText] = useState("");
  const [isLoadingContext, setIsLoadingContext] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState({ type: "", message: "" });

  useEffect(() => {
    let isMounted = true;

    async function loadContext() {
      setIsLoadingContext(true);
      setStatus({ type: "", message: "" });

      try {
        const [profileRes, jobsRes] = await Promise.all([
          fetch("http://127.0.0.1:8000/profile", {
            headers: { Authorization: `Bearer ${token}` },
          }),
          fetch("http://127.0.0.1:8000/jobs", {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        const profileData = profileRes.ok ? await profileRes.json() : { skills: [], experiences: [], educations: [] };
        const jobsData = jobsRes.ok ? await jobsRes.json() : [];

        if (!isMounted) {
          return;
        }

        setProfile({
          ...profileData,
          skills: Array.isArray(profileData.skills) ? profileData.skills : [],
          experiences: Array.isArray(profileData.experiences) ? profileData.experiences : [],
          educations: Array.isArray(profileData.educations) ? profileData.educations : [],
        });
        setJobs(Array.isArray(jobsData) ? jobsData : []);

        if (Array.isArray(jobsData) && jobsData.length > 0) {
          setSelectedJobId(String(jobsData[0].id));
        } else {
          setMode("manual");
        }
      } catch {
        if (isMounted) {
          setStatus({
            type: "error",
            message: "Could not load your profile or saved jobs. Check that the backend is running.",
          });
        }
      } finally {
        if (isMounted) {
          setIsLoadingContext(false);
        }
      }
    }

    if (token) {
      loadContext();
    }

    return () => {
      isMounted = false;
    };
  }, [token]);

  const handleManualChange = (event) => {
    const { name, value } = event.target;
    setManualContext((current) => ({ ...current, [name]: value }));
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setStatus({ type: "", message: "" });
    setDraftText("");

    const payload = mode === "tracked"
      ? { tracked_job_id: Number(selectedJobId) }
      : manualContext;
    const endpoint = documentType === "resume"
      ? "resume-draft"
      : "cover-letter-draft";
    const label = documentType === "resume" ? "Resume" : "Cover letter";

    try {
      const response = await fetch(`http://127.0.0.1:8000/documents/${endpoint}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Failed to generate resume draft.");
      }

      setDraftText(data.resume_draft || data.cover_letter_draft || "");
      setStatus({
        type: "success",
        message: `${label} draft generated for ${data.based_on_job.job_title || "your selected role"}.`,
      });
    } catch (error) {
      setStatus({
        type: "error",
        message: error.message || `Failed to generate ${label.toLowerCase()} draft.`,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftText);
      setStatus({ type: "success", message: "Draft copied to your clipboard." });
    } catch {
      setStatus({ type: "error", message: "Copy failed. You can still select and copy the text manually." });
    }
  };

  const handleDownloadPdf = () => {
    if (!draftText.trim()) {
      setStatus({ type: "error", message: "Generate a draft before downloading a PDF." });
      return;
    }

    const printWindow = window.open("", "_blank", "width=900,height=1200");
    if (!printWindow) {
      setStatus({ type: "error", message: "Pop-up blocked. Allow pop-ups to download the PDF." });
      return;
    }

    const escapedDraft = escapeHtml(draftText);
    const title = documentType === "resume" ? "Resume Draft" : "Cover Letter Draft";
    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <title>${title}</title>
          <style>
            body {
              font-family: "Times New Roman", Georgia, serif;
              margin: 0;
              background: #f3f4f6;
              color: #111827;
            }
            .page {
              max-width: 8.5in;
              margin: 24px auto;
              background: white;
              padding: 0.7in;
              box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
            }
            pre {
              white-space: pre-wrap;
              word-wrap: break-word;
              font-family: "Times New Roman", Georgia, serif;
              font-size: 12pt;
              line-height: 1.45;
              margin: 0;
            }
            @media print {
              body {
                background: white;
              }
              .page {
                margin: 0;
                max-width: none;
                box-shadow: none;
                padding: 0.5in;
              }
            }
          </style>
        </head>
        <body>
          <div class="page">
            <pre>${escapedDraft}</pre>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const generateDisabled = isGenerating || (mode === "tracked" ? !selectedJobId : !manualContext.job_title.trim() || !manualContext.company.trim());
  const documentLabel = documentType === "resume" ? "Resume" : "Cover Letter";

  return (
    <PageShell
      title={`AI ${documentLabel} Draft`}
      subtitle={`Generate a tailored ${documentLabel.toLowerCase()} draft from your profile plus a saved job or pasted job context.`}
      maxWidth="1100px"
    >
      <div style={{ display: "grid", gap: "24px" }}>
        <div className="card" style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button
            type="button"
            className={documentType === "resume" ? "" : "btn-secondary"}
            onClick={() => setDocumentType("resume")}
          >
            Resume Draft
          </button>
          <button
            type="button"
            className={documentType === "coverLetter" ? "" : "btn-secondary"}
            onClick={() => setDocumentType("coverLetter")}
          >
            Cover Letter Draft
          </button>
        </div>

        <div className="card" style={{ display: "grid", gap: "16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
            <div>
              <h2 style={{ marginBottom: "6px" }}>Profile Readiness</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                The generator works best when your profile has concrete skills, experience, and education details.
              </p>
            </div>
            <button type="button" className="btn-secondary" onClick={() => navigate("/profile")}>
              Update Profile
            </button>
          </div>
          <ProfileReadiness profile={profile} />
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(320px, 420px) minmax(0, 1fr)",
            gap: "24px",
            alignItems: "start",
          }}
        >
          <div className="card" style={{ display: "grid", gap: "16px" }}>
            <div>
              <h2 style={{ marginBottom: "6px" }}>Job Context</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                Pick one of your tracked jobs or paste extra context for a role you have not saved yet.
              </p>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                className={mode === "tracked" ? "" : "btn-secondary"}
                onClick={() => setMode("tracked")}
                disabled={jobs.length === 0}
              >
                Use Tracked Job
              </button>
              <button
                type="button"
                className={mode === "manual" ? "" : "btn-secondary"}
                onClick={() => setMode("manual")}
              >
                Paste Job Details
              </button>
            </div>

            {isLoadingContext ? (
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>Loading your profile and jobs...</p>
            ) : mode === "tracked" ? (
              <div style={{ display: "grid", gap: "12px" }}>
                <label>
                  Saved Job
                  <select value={selectedJobId} onChange={(event) => setSelectedJobId(event.target.value)} style={{ marginTop: "6px" }}>
                    {jobs.length === 0 ? (
                      <option value="">No saved jobs available</option>
                    ) : (
                      jobs.map((job) => (
                        <option key={job.id} value={job.id}>
                          {job.title} at {job.company}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <p style={{ color: "var(--text-muted)", fontSize: "13px" }}>
                  We’ll use the saved role title, company, location, and contact notes as job context.
                </p>
              </div>
            ) : (
              <div style={{ display: "grid", gap: "12px" }}>
                <label>
                  Job Title
                  <input name="job_title" value={manualContext.job_title} onChange={handleManualChange} style={{ marginTop: "6px" }} />
                </label>
                <label>
                  Company
                  <input name="company" value={manualContext.company} onChange={handleManualChange} style={{ marginTop: "6px" }} />
                </label>
                <label>
                  Location
                  <input name="location" value={manualContext.location} onChange={handleManualChange} style={{ marginTop: "6px" }} />
                </label>
                <label>
                  Job Description
                  <textarea
                    name="description"
                    rows="5"
                    value={manualContext.description}
                    onChange={handleManualChange}
                    style={{ marginTop: "6px", minHeight: "140px", resize: "vertical" }}
                  />
                </label>
                <label>
                  Requirements
                  <textarea
                    name="requirements"
                    rows="4"
                    value={manualContext.requirements}
                    onChange={handleManualChange}
                    style={{ marginTop: "6px", minHeight: "120px", resize: "vertical" }}
                  />
                </label>
                <label>
                  Extra Notes
                  <textarea
                    name="additional_context"
                    rows="3"
                    value={manualContext.additional_context}
                    onChange={handleManualChange}
                    style={{ marginTop: "6px", minHeight: "110px", resize: "vertical" }}
                  />
                </label>
              </div>
            )}

            <button type="button" onClick={handleGenerate} disabled={generateDisabled}>
              {isGenerating ? "Generating..." : `Generate ${documentLabel} Draft`}
            </button>

            {status.message ? (
              <p style={{ color: status.type === "error" ? "var(--danger)" : "var(--success)", fontSize: "14px" }}>
                {status.message}
              </p>
            ) : null}
          </div>

          <div
            className="card"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0",
              minHeight: "100%",
            }}
          >
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                justifyContent: "flex-start",
                gap: "4px",
                marginBottom: "4px",
              }}
            >
              <h2 style={{ marginBottom: "0" }}>{documentLabel} Preview</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "0" }}>
                Review the AI draft, make edits, and copy or download it.
              </p>
              <div
                style={{
                  display: "flex",
                  gap: "10px",
                  justifyContent: "space-between",
                  alignItems: "center",
                  paddingTop: "0",
                  marginTop: "0",
                  marginBottom: "8px",
                }}
              >
                <button type="button" className="btn-secondary" onClick={handleCopy} disabled={!draftText}>
                  Copy Draft
                </button>
                <button type="button" className="btn-secondary" onClick={handleDownloadPdf} disabled={!draftText}>
                  Download PDF
                </button>
              </div>
            </div>

            <textarea
              value={draftText}
              onChange={(event) => setDraftText(event.target.value)}
              placeholder={`Your generated ${documentLabel.toLowerCase()} draft will appear here.`}
              rows="20"
              style={{
                width: "100%",
                resize: "vertical",
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                marginTop: "0",
                minHeight: "420px",
              }}
            />
          </div>
        </div>
      </div>
    </PageShell>
  );
}
