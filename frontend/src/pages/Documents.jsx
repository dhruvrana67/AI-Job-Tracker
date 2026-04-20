import { useEffect, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageShell from "../components/PageShell";
import { useAuth } from "../context/AuthContext";
import { API_BASE } from "../lib/api";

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
        <div key={item.label} className="document-stat-card">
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
  const [draftsByType, setDraftsByType] = useState({ resume: "", cover_letter: "" });
  const [isLoadingContext, setIsLoadingContext] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isImproving, setIsImproving] = useState(false);
  const [activeImproveAction, setActiveImproveAction] = useState("");
  const [status, setStatus] = useState({ type: "", message: "" });
  const statusId = useId();
  const draftText = draftsByType[documentType] || "";
  const isBusy = isGenerating || isSaving || isImproving;

  useEffect(() => {
    const controller = new AbortController();

    async function loadContext() {
      setIsLoadingContext(true);
      setStatus({ type: "", message: "" });

      try {
        const [profileRes, jobsRes] = await Promise.all([
          fetch(`${API_BASE}/profile`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          }),
          fetch(`${API_BASE}/jobs`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          }),
        ]);

        const profileData = profileRes.ok ? await profileRes.json() : { skills: [], experiences: [], educations: [] };
        const jobsData = jobsRes.ok ? await jobsRes.json() : [];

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
      } catch (error) {
        if (error.name === "AbortError") {
          return;
        }
        setStatus({
          type: "error",
          message: "Could not load your profile or saved jobs. Check that the backend is running.",
        });
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingContext(false);
        }
      }
    }

    if (token) {
      loadContext();
    }

    return () => {
      controller.abort();
    };
  }, [token]);

  const handleManualChange = (event) => {
    const { name, value } = event.target;
    setManualContext((current) => ({ ...current, [name]: value }));
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setStatus({ type: "", message: "" });
    setDraftsByType((current) => ({ ...current, [documentType]: "" }));

    const payload = mode === "tracked"
      ? { tracked_job_id: Number(selectedJobId) }
      : manualContext;
    const endpoint = documentType === "resume" ? "resume-draft" : "cover-letter-draft";
    const label = documentType === "resume" ? "Resume" : "Cover letter";

    try {
      const response = await fetch(`${API_BASE}/documents/${endpoint}`, {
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

      setDraftsByType((current) => ({
        ...current,
        [documentType]: data.resume_draft || data.cover_letter_draft || "",
      }));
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

  const handleDraftTextChange = (event) => {
    const { value } = event.target;
    setDraftsByType((current) => ({ ...current, [documentType]: value }));
  };

  const handleClearDraft = () => {
    setDraftsByType((current) => ({ ...current, [documentType]: "" }));
    setStatus({ type: "success", message: `${documentLabel} draft cleared.` });
  };

  const handleImproveDraft = async (action) => {
    if (!draftText.trim()) {
      setStatus({ type: "error", message: "Generate a draft before using improve actions." });
      return;
    }

    setIsImproving(true);
    setActiveImproveAction(action);
    setStatus({ type: "", message: "" });

    const payload = {
      document_type: documentType,
      current_draft: draftText,
      action,
      ...(mode === "tracked"
        ? { tracked_job_id: Number(selectedJobId) }
        : manualContext),
    };

    try {
      const response = await fetch(`${API_BASE}/documents/improve-draft`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Failed to improve draft.");
      }

      setDraftsByType((current) => ({
        ...current,
        [documentType]: data.improved_draft || draftText,
      }));
      const actionLabels = {
        rewrite: "rewritten",
        professional: "more professional",
        shorten: "shortened",
        expand: "expanded",
      };
      setStatus({ type: "success", message: `Draft successfully ${actionLabels[action] || "updated"}.` });
    } catch (error) {
      setStatus({
        type: "error",
        message: error.message || "Failed to improve draft.",
      });
    } finally {
      setIsImproving(false);
      setActiveImproveAction("");
    }
  };

  const handleSaveDraft = async () => {
    if (!draftText.trim()) {
      setStatus({ type: "error", message: "Generate a draft before saving it." });
      return;
    }

    setIsSaving(true);
    setStatus({ type: "", message: "" });

    const payload = {
      document_type: documentType,
      current_draft: draftText,
      ...(mode === "tracked"
        ? { tracked_job_id: Number(selectedJobId) }
        : manualContext),
    };

    try {
      const response = await fetch(`${API_BASE}/documents/save-draft`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok) {
        throw new Error(data.detail || "Failed to save draft.");
      }

      setStatus({
        type: "success",
        message: data.message || `${documentLabel} draft saved successfully.`,
      });
    } catch (error) {
      const message = error?.message === "Failed to fetch"
        ? "Could not reach the save-draft endpoint. Restart the backend and verify the documents table is available."
        : (error.message || "Failed to save draft.");
      setStatus({
        type: "error",
        message,
      });
    } finally {
      setIsSaving(false);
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

  const generateDisabled = isBusy || (mode === "tracked" ? !selectedJobId : !manualContext.job_title.trim() || !manualContext.company.trim());
  const documentLabel = documentType === "resume" ? "Resume" : "Cover Letter";

  return (
    <PageShell
      title="Documents"
      maxWidth="1100px"
      centeredHeader
    >
      <div style={{ display: "grid", gap: "24px" }}>
        <div style={{ textAlign: "center" }}>
          <h2 style={{ marginBottom: "6px" }}>{`AI ${documentLabel} Draft`}</h2>
          <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            {`Generate a tailored ${documentLabel.toLowerCase()} draft from your profile plus a saved job or pasted job context.`}
          </p>
        </div>

        <div
          className="card document-type-switcher"
          role="group"
          aria-label="Document type"
          style={{
            display: "flex",
            gap: "10px",
            flexWrap: "wrap",
            justifyContent: "center",
          }}
        >
          <button
            type="button"
            className={documentType === "resume" ? "" : "btn-secondary"}
            onClick={() => setDocumentType("resume")}
            disabled={isBusy}
            aria-pressed={documentType === "resume"}
          >
            Resume Draft
          </button>
          <button
            type="button"
            className={documentType === "cover_letter" ? "" : "btn-secondary"}
            onClick={() => setDocumentType("cover_letter")}
            disabled={isBusy}
            aria-pressed={documentType === "cover_letter"}
          >
            Cover Letter Draft
          </button>
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", padding: "0", overflow: "hidden" }}>
          <div className="document-preview-header">
            <div className="document-preview-topline">
              <div>
                <h2 style={{ marginBottom: "6px" }}>Profile Readiness</h2>
                <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "0" }}>
                  The generator works best when your profile has concrete skills, experience, and education details.
                </p>
              </div>
              <button type="button" className="btn-secondary" onClick={() => navigate("/profile")}>
                Update Profile
              </button>
            </div>
          </div>
          <div className="document-editor-shell">
            <div className="document-editor-heading">Profile Snapshot</div>
            <ProfileReadiness profile={profile} />
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(320px, 420px) minmax(0, 1fr)",
            gap: "24px",
            alignItems: "start",
          }}
        >
          <div
            className="card"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0",
              minHeight: "100%",
              padding: "0",
              overflow: "hidden",
            }}
          >
            <div className="document-preview-header">
              <div className="document-preview-topline">
                <div className="document-section-intro">
                  <h2 style={{ marginBottom: "6px" }}>Job Context</h2>
                  <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "0" }}>
                    Pick one of your tracked jobs or paste extra context for a role you have not saved yet.
                  </p>
                </div>
              </div>

              <div className="document-toolbar-group">
                <div className="document-toolbar-label">Context Source</div>
                <div className="document-toolbar-row" role="group" aria-label="Job context source">
                  <button
                    type="button"
                    className={mode === "tracked" ? "" : "btn-secondary"}
                    onClick={() => setMode("tracked")}
                    disabled={jobs.length === 0 || isBusy}
                    aria-pressed={mode === "tracked"}
                  >
                    Use Tracked Job
                  </button>
                  <button
                    type="button"
                    className={mode === "manual" ? "" : "btn-secondary"}
                    onClick={() => setMode("manual")}
                    disabled={isBusy}
                    aria-pressed={mode === "manual"}
                  >
                    Paste Job Details
                  </button>
                </div>
              </div>
            </div>

            <div className="document-editor-shell">
              <div className="document-editor-heading">
                {mode === "tracked" ? "Tracked Job Setup" : "Manual Job Details"}
              </div>

              {isLoadingContext ? (
                <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>Loading your profile and jobs...</p>
              ) : mode === "tracked" ? (
                <div style={{ display: "grid", gap: "12px", maxWidth: "320px" }}>
                  <label>
                    Saved Job
                    <select
                      value={selectedJobId}
                      onChange={(event) => setSelectedJobId(event.target.value)}
                      style={{ marginTop: "6px" }}
                    >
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
                    <input
                      name="job_title"
                      value={manualContext.job_title}
                      onChange={handleManualChange}
                      style={{ marginTop: "6px" }}
                    />
                  </label>
                  <label>
                    Company
                    <input
                      name="company"
                      value={manualContext.company}
                      onChange={handleManualChange}
                      style={{ marginTop: "6px" }}
                    />
                  </label>
                  <label>
                    Location
                    <input
                      name="location"
                      value={manualContext.location}
                      onChange={handleManualChange}
                      style={{ marginTop: "6px" }}
                    />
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
                <p
                  id={statusId}
                  role={status.type === "error" ? "alert" : "status"}
                  aria-live="polite"
                  style={{ color: status.type === "error" ? "var(--danger)" : "var(--success)", fontSize: "14px" }}
                >
                  {status.message}
                </p>
              ) : null}
            </div>
          </div>

          <div
            className="card"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "14px",
              minHeight: "100%",
              padding: "0",
              overflow: "hidden",
            }}
          >
            <div className="document-preview-header">
              <div className="document-preview-topline">
                <div className="document-section-intro">
                  <h2 style={{ marginBottom: "6px" }}>{documentLabel} Preview</h2>
                  <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "0" }}>
                    Review the AI draft, make edits, and export a clean final version.
                  </p>
                </div>
              </div>

              <div className="document-toolbar-group">
                <div className="document-toolbar-label">Improve Draft</div>
                <div className="document-toolbar-row">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleImproveDraft("professional")}
                    disabled={!draftText || isBusy}
                  >
                    {activeImproveAction === "professional" ? "Improving..." : "Professional"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleImproveDraft("shorten")}
                    disabled={!draftText || isBusy}
                  >
                    {activeImproveAction === "shorten" ? "Improving..." : "Shorten"}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleImproveDraft("expand")}
                    disabled={!draftText || isBusy}
                  >
                    {activeImproveAction === "expand" ? "Improving..." : "Expand"}
                  </button>
                </div>
              </div>

              <div className="document-toolbar-group">
                <div className="document-toolbar-label">Draft Actions</div>
                <div className="document-toolbar-row document-toolbar-row-split">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleSaveDraft}
                    disabled={!draftText || isBusy}
                  >
                    {isSaving ? "Saving..." : "Save Draft"}
                  </button>
                  <button type="button" className="btn-secondary" onClick={handleCopy} disabled={!draftText || isBusy}>
                    Copy Draft
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleDownloadPdf}
                    disabled={!draftText || isBusy}
                  >
                    Download PDF
                  </button>
                </div>
              </div>
            </div>

            <div className="document-editor-shell">
              <div className="document-editor-heading">
                {draftText ? `${documentLabel} Draft Editor` : `Start your ${documentLabel.toLowerCase()} here`}
              </div>
              <textarea
                value={draftText}
                onChange={handleDraftTextChange}
                placeholder={`Your generated ${documentLabel.toLowerCase()} draft will appear here.`}
                rows="20"
                aria-describedby={status.message ? statusId : undefined}
                aria-label={`${documentLabel} draft editor`}
                className="document-editor-textarea"
                style={{
                  width: "100%",
                  resize: "vertical",
                  fontFamily: documentType === "resume"
                    ? '"Georgia", "Times New Roman", serif'
                    : '"Georgia", "Times New Roman", serif',
                  marginTop: "0",
                  minHeight: "420px",
                }}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => handleImproveDraft("rewrite")}
                  disabled={!draftText || isBusy}
                >
                  {activeImproveAction === "rewrite" ? "Rewriting..." : `Rewrite ${documentLabel}`}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleClearDraft}
                  disabled={!draftText || isBusy}
                >
                  Clear
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
