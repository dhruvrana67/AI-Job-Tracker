import { useEffect, useId, useMemo, useState } from "react";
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

const EMPTY_UPLOAD_FORM = {
  title: "",
  type: "resume",
  status: "Draft",
  tags: "",
  jobId: "",
  versionNotes: "Initial upload",
};

const EMPTY_LIBRARY_FILTERS = {
  q: "",
  type: "all",
  status: "all",
  tag: "",
  sortBy: "updated_at",
  sortOrder: "desc",
  view: "active",
};

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function normalizeTagsInput(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDate(value) {
  if (!value) {
    return "Just now";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function triggerDownload(downloadUrl, fileName) {
  const anchor = document.createElement("a");
  anchor.href = downloadUrl;
  anchor.download = fileName || "";
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

function StatusBanner({ status, statusId }) {
  if (!status.message) {
    return null;
  }

  const isError = status.type === "error";
  return (
    <div
      id={statusId}
      role={isError ? "alert" : "status"}
      className="card"
      style={{
        borderColor: isError ? "color-mix(in srgb, var(--danger) 45%, var(--border) 55%)" : undefined,
        background: isError
          ? "linear-gradient(180deg, color-mix(in srgb, var(--bg-card) 86%, var(--danger) 14%), var(--bg-card))"
          : "linear-gradient(180deg, color-mix(in srgb, var(--bg-card) 86%, var(--success) 14%), var(--bg-card))",
      }}
    >
      <strong style={{ color: isError ? "var(--danger)" : "var(--success)" }}>
        {isError ? "Something needs attention" : "Update saved"}
      </strong>
      <p style={{ marginTop: "8px" }}>{status.message}</p>
    </div>
  );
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

function LibraryCard({
  document,
  jobsById,
  metadataDraft,
  selectedVersionId,
  selectedLinkJobId,
  pendingVersionNotes,
  onMetadataChange,
  onSaveMetadata,
  onSelectVersion,
  onDownload,
  onRename,
  onDuplicate,
  onArchiveToggle,
  onVersionFileChange,
  onVersionNotesChange,
  onUploadVersion,
  onLinkJobChange,
  onLinkJob,
  onUnlinkJob,
  isWorking,
}) {
  const versions = [...(document.versions || [])].sort(
    (a, b) => (b.version_number || 0) - (a.version_number || 0)
  );
  const selectedVersion =
    versions.find((version) => version.id === selectedVersionId) || document.current_version || versions[0];

  return (
    <div className="card" style={{ display: "grid", gap: "18px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: "16px",
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "grid", gap: "6px" }}>
          <h2 style={{ marginBottom: 0 }}>{document.title}</h2>
          <div style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            {document.document_type || "document"} • {document.status} • Updated {formatDate(document.updated_at)}
          </div>
          <div style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            {document.version_count} version{document.version_count === 1 ? "" : "s"}
            {document.is_archived ? " • Archived" : ""}
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button type="button" className="btn-secondary" onClick={() => onRename(document)} disabled={isWorking}>
            Rename
          </button>
          <button type="button" className="btn-secondary" onClick={() => onDuplicate(document.id)} disabled={isWorking}>
            Duplicate
          </button>
          <button type="button" onClick={() => onArchiveToggle(document)} disabled={isWorking}>
            {document.is_archived ? "Restore" : "Archive"}
          </button>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          gap: "18px",
        }}
      >
        <div style={{ display: "grid", gap: "10px" }}>
          <div style={{ fontWeight: 600, color: "var(--text-strong)" }}>Metadata</div>
          <label>
            Type
            <select
              value={metadataDraft?.document_type || document.document_type || "resume"}
              onChange={(event) => onMetadataChange(document.id, "document_type", event.target.value)}
            >
              <option value="resume">Resume</option>
              <option value="cover_letter">Cover Letter</option>
              <option value="portfolio">Portfolio</option>
              <option value="certificate">Certificate</option>
              <option value="notes">Notes</option>
            </select>
          </label>
          <label>
            Status
            <select
              value={metadataDraft?.status || document.status || "Draft"}
              onChange={(event) => onMetadataChange(document.id, "status", event.target.value)}
            >
              <option value="Draft">Draft</option>
              <option value="Ready">Ready</option>
              <option value="Submitted">Submitted</option>
              <option value="Reference">Reference</option>
            </select>
          </label>
          <label>
            Tags
            <input
              value={metadataDraft?.tags || ""}
              onChange={(event) => onMetadataChange(document.id, "tags", event.target.value)}
              placeholder="resume, spring, interview"
            />
          </label>
          <button type="button" className="btn-secondary" onClick={() => onSaveMetadata(document.id)} disabled={isWorking}>
            Save Metadata
          </button>
        </div>

        <div style={{ display: "grid", gap: "10px" }}>
          <div style={{ fontWeight: 600, color: "var(--text-strong)" }}>Version History</div>
          <label>
            Selected Version
            <select
              value={selectedVersion?.id || ""}
              onChange={(event) => onSelectVersion(document.id, event.target.value)}
            >
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  {`v${version.version_number} • ${formatDate(version.created_at)}`}
                </option>
              ))}
            </select>
          </label>
          <div style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            {selectedVersion?.file_name || "No file name saved"}
          </div>
          <div style={{ color: "var(--text-muted)", fontSize: "14px" }}>
            {selectedVersion?.notes || "No version note saved for this version."}
          </div>
          {selectedVersion?.content ? (
            <textarea
              readOnly
              rows="5"
              value={selectedVersion.content}
              style={{ resize: "vertical" }}
            />
          ) : null}
          <button type="button" onClick={() => onDownload(document.id, selectedVersion?.id)} disabled={isWorking}>
            Download Selected Version
          </button>
        </div>

        <div style={{ display: "grid", gap: "10px" }}>
          <div style={{ fontWeight: 600, color: "var(--text-strong)" }}>Job Links</div>
          <label>
            Link To Job
            <select
              value={selectedLinkJobId || ""}
              onChange={(event) => onLinkJobChange(document.id, event.target.value)}
            >
              <option value="">Choose a tracked job</option>
              {Object.values(jobsById).map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} at {job.company}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-secondary" onClick={() => onLinkJob(document.id)} disabled={isWorking || !selectedLinkJobId}>
            Link Document
          </button>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {(document.linked_job_ids || []).length === 0 ? (
              <span style={{ color: "var(--text-muted)", fontSize: "14px" }}>Not linked to a job yet.</span>
            ) : (
              document.linked_job_ids.map((jobId) => (
                <button
                  key={jobId}
                  type="button"
                  className="btn-secondary"
                  onClick={() => onUnlinkJob(document.id, jobId)}
                  disabled={isWorking}
                  style={{ padding: "6px 10px" }}
                >
                  {jobsById[jobId] ? `${jobsById[jobId].title} ×` : `Job ${jobId} ×`}
                </button>
              ))
            )}
          </div>
          <label>
            Upload New Version
            <input type="file" accept=".pdf,.docx,.txt" onChange={(event) => onVersionFileChange(document.id, event.target.files?.[0] || null)} />
          </label>
          <input
            value={pendingVersionNotes || ""}
            onChange={(event) => onVersionNotesChange(document.id, event.target.value)}
            placeholder="What changed in this version?"
          />
          <button type="button" className="btn-secondary" onClick={() => onUploadVersion(document.id)} disabled={isWorking}>
            Upload Version
          </button>
        </div>
      </div>

      {document.tags?.length ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {document.tags.map((tag) => (
            <span
              key={`${document.id}-${tag}`}
              style={{
                padding: "6px 10px",
                borderRadius: "999px",
                background: "color-mix(in srgb, var(--bg-card) 84%, var(--accent) 16%)",
                color: "var(--text-strong)",
                fontSize: "13px",
              }}
            >
              #{tag}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function Documents() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const statusId = useId();
  const libraryStatusId = useId();

  const [activeTab, setActiveTab] = useState("library");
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

  const [documents, setDocuments] = useState([]);
  const [libraryFilters, setLibraryFilters] = useState(EMPTY_LIBRARY_FILTERS);
  const [libraryStatus, setLibraryStatus] = useState({ type: "", message: "" });
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);
  const [isLibraryWorking, setIsLibraryWorking] = useState(false);
  const [libraryRefreshKey, setLibraryRefreshKey] = useState(0);
  const [uploadForm, setUploadForm] = useState(EMPTY_UPLOAD_FORM);
  const [uploadFile, setUploadFile] = useState(null);
  const [metadataDrafts, setMetadataDrafts] = useState({});
  const [selectedVersions, setSelectedVersions] = useState({});
  const [pendingVersionFiles, setPendingVersionFiles] = useState({});
  const [pendingVersionNotes, setPendingVersionNotes] = useState({});
  const [pendingLinkJobs, setPendingLinkJobs] = useState({});

  const draftText = draftsByType[documentType] || "";
  const isBusy = isGenerating || isSaving || isImproving;
  const deferredQuery = libraryFilters.q.trim();

  const jobsById = useMemo(
    () =>
      jobs.reduce((accumulator, job) => {
        accumulator[job.id] = job;
        return accumulator;
      }, {}),
    [jobs]
  );

  useEffect(() => {
    const controller = new AbortController();

    async function loadProfileAndJobs() {
      setIsLoadingContext(true);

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
          setSelectedJobId((current) => current || String(jobsData[0].id));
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
      loadProfileAndJobs();
    }

    return () => controller.abort();
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadDocuments() {
      setIsLoadingLibrary(true);
      try {
        const params = new URLSearchParams();
        if (deferredQuery) {
          params.set("q", deferredQuery);
        }
        if (libraryFilters.type !== "all") {
          params.set("type", libraryFilters.type);
        }
        if (libraryFilters.status !== "all") {
          params.set("status", libraryFilters.status);
        }
        if (libraryFilters.tag.trim()) {
          params.set("tag", libraryFilters.tag.trim());
        }
        params.set("sort_by", libraryFilters.sortBy);
        params.set("sort_order", libraryFilters.sortOrder);
        if (libraryFilters.view === "archived") {
          params.set("archived_only", "true");
        }

        const response = await fetch(`${API_BASE}/documents?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const data = response.ok ? await response.json() : [];
        setDocuments(Array.isArray(data) ? data : []);
      } catch (error) {
        if (error.name === "AbortError") {
          return;
        }
        setLibraryStatus({
          type: "error",
          message: "Could not load the document library. Check that the backend is running.",
        });
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingLibrary(false);
        }
      }
    }

    if (token) {
      loadDocuments();
    }

    return () => controller.abort();
  }, [
    token,
    deferredQuery,
    libraryFilters.type,
    libraryFilters.status,
    libraryFilters.tag,
    libraryFilters.sortBy,
    libraryFilters.sortOrder,
    libraryFilters.view,
    libraryRefreshKey,
  ]);

  useEffect(() => {
    setMetadataDrafts((current) => {
      const next = {};
      documents.forEach((document) => {
        next[document.id] = current[document.id] || {
          document_type: document.document_type || "resume",
          status: document.status || "Draft",
          tags: (document.tags || []).join(", "),
        };
      });
      return next;
    });
    setSelectedVersions((current) => {
      const next = { ...current };
      documents.forEach((document) => {
        if (!next[document.id]) {
          next[document.id] = document.current_version_id || "";
        }
      });
      return next;
    });
  }, [documents]);

  const handleManualChange = (event) => {
    const { name, value } = event.target;
    setManualContext((current) => ({ ...current, [name]: value }));
  };

  const handleGenerate = async () => {
    setIsGenerating(true);
    setStatus({ type: "", message: "" });
    setDraftsByType((current) => ({ ...current, [documentType]: "" }));

    const payload = mode === "tracked" ? { tracked_job_id: Number(selectedJobId) } : manualContext;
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
        throw new Error(data.detail || "Failed to generate draft.");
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
    const label = documentType === "resume" ? "Resume" : "Cover Letter";
    setDraftsByType((current) => ({ ...current, [documentType]: "" }));
    setStatus({ type: "success", message: `${label} draft cleared.` });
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
      ...(mode === "tracked" ? { tracked_job_id: Number(selectedJobId) } : manualContext),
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
        professional: "made more professional",
        shorten: "shortened",
        expand: "expanded",
      };
      setStatus({ type: "success", message: `Draft successfully ${actionLabels[action] || "updated"}.` });
    } catch (error) {
      setStatus({ type: "error", message: error.message || "Failed to improve draft." });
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
      ...(mode === "tracked" ? { tracked_job_id: Number(selectedJobId) } : manualContext),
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
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Failed to save draft.");
      }

      setStatus({
        type: "success",
        message: data.message || "Draft saved successfully.",
      });
      setActiveTab("library");
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setStatus({
        type: "error",
        message: error?.message === "Failed to fetch"
          ? "Could not reach the save-draft endpoint. Restart the backend and verify the documents table is available."
          : error.message || "Failed to save draft.",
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

  const updateLibraryFilter = (field, value) => {
    setLibraryFilters((current) => ({ ...current, [field]: value }));
  };

  const handleUploadFormChange = (field, value) => {
    setUploadForm((current) => ({ ...current, [field]: value }));
  };

  const handleUploadDocument = async (event) => {
    event.preventDefault();

    if (!uploadFile) {
      setLibraryStatus({ type: "error", message: "Choose a file before uploading." });
      return;
    }

    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    const formData = new FormData();
    formData.append("file", uploadFile);
    formData.append("title", uploadForm.title);
    formData.append("type", uploadForm.type);
    formData.append("status", uploadForm.status);
    formData.append("tags", uploadForm.tags);
    formData.append("version_notes", uploadForm.versionNotes);
    if (uploadForm.jobId) {
      formData.append("job_id", uploadForm.jobId);
    }

    try {
      const response = await fetch(`${API_BASE}/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Upload failed.");
      }

      setUploadForm(EMPTY_UPLOAD_FORM);
      setUploadFile(null);
      setLibraryStatus({
        type: "success",
        message: data.message || "Document uploaded successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Upload failed.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleMetadataChange = (documentId, field, value) => {
    setMetadataDrafts((current) => ({
      ...current,
      [documentId]: {
        ...(current[documentId] || {}),
        [field]: value,
      },
    }));
  };

  const handleSaveMetadata = async (documentId) => {
    const draft = metadataDrafts[documentId];
    if (!draft) {
      return;
    }

    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    try {
      const response = await fetch(`${API_BASE}/documents/${documentId}/metadata`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          document_type: draft.document_type,
          status: draft.status,
          tags: normalizeTagsInput(draft.tags || ""),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not save document metadata.");
      }

      setLibraryStatus({
        type: "success",
        message: data.message || "Document metadata updated.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Could not save document metadata.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleRenameDocument = async (document) => {
    const nextTitle = window.prompt("Rename document", document.title || "");
    if (!nextTitle || nextTitle.trim() === document.title) {
      return;
    }

    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    try {
      const response = await fetch(`${API_BASE}/documents/${document.id}/rename`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ title: nextTitle.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Rename failed.");
      }

      setLibraryStatus({
        type: "success",
        message: data.message || "Document renamed successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Rename failed.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleDuplicateDocument = async (documentId) => {
    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });
    try {
      const response = await fetch(`${API_BASE}/documents/${documentId}/duplicate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Duplicate failed.");
      }

      setLibraryStatus({
        type: "success",
        message: data.message || "Document duplicated successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Duplicate failed.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleArchiveToggle = async (document) => {
    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    try {
      const action = document.is_archived ? "restore" : "archive";
      const response = await fetch(`${API_BASE}/documents/${document.id}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not update archive status.");
      }

      setLibraryStatus({
        type: "success",
        message: data.message || "Document updated successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Could not update archive status.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleSelectVersion = (documentId, versionId) => {
    setSelectedVersions((current) => ({ ...current, [documentId]: versionId }));
  };

  const handleDownloadDocument = async (documentId, versionId) => {
    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    try {
      const params = versionId ? `?version_id=${encodeURIComponent(versionId)}` : "";
      const response = await fetch(`${API_BASE}/documents/${documentId}/download${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Download failed.");
      }

      triggerDownload(data.download_url, data.file_name);
      setLibraryStatus({
        type: "success",
        message: "Download started.",
      });
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Download failed.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleVersionFileChange = (documentId, file) => {
    setPendingVersionFiles((current) => ({ ...current, [documentId]: file }));
  };

  const handleVersionNotesChange = (documentId, value) => {
    setPendingVersionNotes((current) => ({ ...current, [documentId]: value }));
  };

  const handleUploadVersion = async (documentId) => {
    const file = pendingVersionFiles[documentId];
    if (!file) {
      setLibraryStatus({ type: "error", message: "Choose a file before uploading a new version." });
      return;
    }

    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    const formData = new FormData();
    formData.append("file", file);
    formData.append("notes", pendingVersionNotes[documentId] || "Uploaded a new version");

    try {
      const response = await fetch(`${API_BASE}/documents/${documentId}/versions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not upload the new version.");
      }

      setPendingVersionFiles((current) => ({ ...current, [documentId]: null }));
      setPendingVersionNotes((current) => ({ ...current, [documentId]: "" }));
      setLibraryStatus({
        type: "success",
        message: data.message || "Version uploaded successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Could not upload the new version.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleLinkJobChange = (documentId, value) => {
    setPendingLinkJobs((current) => ({ ...current, [documentId]: value }));
  };

  const handleLinkJob = async (documentId) => {
    const jobId = pendingLinkJobs[documentId];
    if (!jobId) {
      return;
    }

    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    try {
      const response = await fetch(`${API_BASE}/documents/${documentId}/link`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ job_id: Number(jobId) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not link the document to this job.");
      }

      setPendingLinkJobs((current) => ({ ...current, [documentId]: "" }));
      setLibraryStatus({
        type: "success",
        message: data.message || "Document linked successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Could not link the document to this job.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const handleUnlinkJob = async (documentId, jobId) => {
    setIsLibraryWorking(true);
    setLibraryStatus({ type: "", message: "" });

    try {
      const response = await fetch(`${API_BASE}/documents/${documentId}/unlink`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ job_id: Number(jobId) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not unlink the document.");
      }

      setLibraryStatus({
        type: "success",
        message: data.message || "Document unlinked successfully.",
      });
      setLibraryRefreshKey((current) => current + 1);
    } catch (error) {
      setLibraryStatus({
        type: "error",
        message: error.message || "Could not unlink the document.",
      });
    } finally {
      setIsLibraryWorking(false);
    }
  };

  const generateDisabled = isBusy || (
    mode === "tracked"
      ? !selectedJobId
      : !manualContext.job_title.trim() || !manualContext.company.trim()
  );
  const documentLabel = documentType === "resume" ? "Resume" : "Cover Letter";

  return (
    <PageShell
      title="Documents"
      subtitle="Manage your global document library, link artifacts to jobs, and generate fresh drafts from your saved profile."
      maxWidth="1200px"
    >
      <div style={{ display: "grid", gap: "20px" }}>
        <div
          className="card"
          style={{
            display: "flex",
            gap: "10px",
            justifyContent: "center",
            flexWrap: "wrap",
          }}
          role="tablist"
          aria-label="Document workspace mode"
        >
          <button
            type="button"
            onClick={() => setActiveTab("library")}
            className={activeTab === "library" ? "" : "btn-secondary"}
            aria-pressed={activeTab === "library"}
          >
            Library
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className={activeTab === "studio" ? "" : "btn-secondary"}
            aria-pressed={activeTab === "studio"}
          >
            AI Draft Studio
          </button>
        </div>

        {activeTab === "library" ? (
          <>
            <StatusBanner status={libraryStatus} statusId={libraryStatusId} />

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(280px, 360px) minmax(0, 1fr)",
                gap: "20px",
                alignItems: "start",
              }}
            >
              <form className="card" style={{ display: "grid", gap: "12px" }} onSubmit={handleUploadDocument}>
                <div>
                  <h2 style={{ marginBottom: "6px" }}>Upload To Library</h2>
                  <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                    Upload resumes, cover letters, portfolios, and notes into one reusable library.
                  </p>
                </div>

                <label>
                  Title
                  <input
                    value={uploadForm.title}
                    onChange={(event) => handleUploadFormChange("title", event.target.value)}
                    placeholder="Spring Resume Final"
                    required
                  />
                </label>

                <label>
                  Type
                  <select
                    value={uploadForm.type}
                    onChange={(event) => handleUploadFormChange("type", event.target.value)}
                  >
                    <option value="resume">Resume</option>
                    <option value="cover_letter">Cover Letter</option>
                    <option value="portfolio">Portfolio</option>
                    <option value="certificate">Certificate</option>
                    <option value="notes">Notes</option>
                  </select>
                </label>

                <label>
                  Status
                  <select
                    value={uploadForm.status}
                    onChange={(event) => handleUploadFormChange("status", event.target.value)}
                  >
                    <option value="Draft">Draft</option>
                    <option value="Ready">Ready</option>
                    <option value="Submitted">Submitted</option>
                    <option value="Reference">Reference</option>
                  </select>
                </label>

                <label>
                  Tags
                  <input
                    value={uploadForm.tags}
                    onChange={(event) => handleUploadFormChange("tags", event.target.value)}
                    placeholder="spring, onsite, backend"
                  />
                </label>

                <label>
                  Link To Job
                  <select
                    value={uploadForm.jobId}
                    onChange={(event) => handleUploadFormChange("jobId", event.target.value)}
                  >
                    <option value="">No job link yet</option>
                    {jobs.map((job) => (
                      <option key={job.id} value={job.id}>
                        {job.title} at {job.company}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Version Note
                  <input
                    value={uploadForm.versionNotes}
                    onChange={(event) => handleUploadFormChange("versionNotes", event.target.value)}
                    placeholder="Initial upload"
                  />
                </label>

                <label>
                  File
                  <input
                    type="file"
                    accept=".pdf,.docx,.txt"
                    onChange={(event) => setUploadFile(event.target.files?.[0] || null)}
                  />
                </label>

                <button type="submit" disabled={isLibraryWorking}>
                  {isLibraryWorking ? "Uploading..." : "Upload Document"}
                </button>
              </form>

              <div style={{ display: "grid", gap: "16px" }}>
                <div className="card" style={{ display: "grid", gap: "12px" }}>
                  <div>
                    <h2 style={{ marginBottom: "6px" }}>Library Filters</h2>
                    <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                      Filter by type, status, tag, and updated date so you can pull the right artifact quickly.
                    </p>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                      gap: "12px",
                    }}
                  >
                    <label>
                      Search
                      <input
                        value={libraryFilters.q}
                        onChange={(event) => updateLibraryFilter("q", event.target.value)}
                        placeholder="Title, company, or job"
                      />
                    </label>
                    <label>
                      Type
                      <select
                        value={libraryFilters.type}
                        onChange={(event) => updateLibraryFilter("type", event.target.value)}
                      >
                        <option value="all">All types</option>
                        <option value="resume">Resume</option>
                        <option value="cover_letter">Cover Letter</option>
                        <option value="portfolio">Portfolio</option>
                        <option value="certificate">Certificate</option>
                        <option value="notes">Notes</option>
                      </select>
                    </label>
                    <label>
                      Status
                      <select
                        value={libraryFilters.status}
                        onChange={(event) => updateLibraryFilter("status", event.target.value)}
                      >
                        <option value="all">All statuses</option>
                        <option value="Draft">Draft</option>
                        <option value="Ready">Ready</option>
                        <option value="Submitted">Submitted</option>
                        <option value="Reference">Reference</option>
                      </select>
                    </label>
                    <label>
                      Tag
                      <input
                        value={libraryFilters.tag}
                        onChange={(event) => updateLibraryFilter("tag", event.target.value)}
                        placeholder="interview"
                      />
                    </label>
                    <label>
                      Sort By
                      <select
                        value={libraryFilters.sortBy}
                        onChange={(event) => updateLibraryFilter("sortBy", event.target.value)}
                      >
                        <option value="updated_at">Updated date</option>
                        <option value="title">Title</option>
                        <option value="status">Status</option>
                        <option value="type">Type</option>
                      </select>
                    </label>
                    <label>
                      Order
                      <select
                        value={libraryFilters.sortOrder}
                        onChange={(event) => updateLibraryFilter("sortOrder", event.target.value)}
                      >
                        <option value="desc">Newest first</option>
                        <option value="asc">Oldest first</option>
                      </select>
                    </label>
                  </div>

                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={libraryFilters.view === "active" ? "" : "btn-secondary"}
                      onClick={() => updateLibraryFilter("view", "active")}
                    >
                      Active Library
                    </button>
                    <button
                      type="button"
                      className={libraryFilters.view === "archived" ? "" : "btn-secondary"}
                      onClick={() => updateLibraryFilter("view", "archived")}
                    >
                      Archived Library
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => setLibraryFilters(EMPTY_LIBRARY_FILTERS)}>
                      Reset Filters
                    </button>
                  </div>
                </div>

                {isLoadingLibrary ? (
                  <div className="card">
                    <p style={{ color: "var(--text-muted)" }}>Loading your document library...</p>
                  </div>
                ) : documents.length === 0 ? (
                  <div className="card">
                    <p style={{ color: "var(--text-muted)" }}>
                      {libraryFilters.view === "archived"
                        ? "No archived documents yet."
                        : "No documents match your current filters."}
                    </p>
                  </div>
                ) : (
                  documents.map((document) => (
                    <LibraryCard
                      key={document.id}
                      document={document}
                      jobsById={jobsById}
                      metadataDraft={metadataDrafts[document.id]}
                      selectedVersionId={selectedVersions[document.id]}
                      selectedLinkJobId={pendingLinkJobs[document.id]}
                      pendingVersionNotes={pendingVersionNotes[document.id]}
                      onMetadataChange={handleMetadataChange}
                      onSaveMetadata={handleSaveMetadata}
                      onSelectVersion={handleSelectVersion}
                      onDownload={handleDownloadDocument}
                      onRename={handleRenameDocument}
                      onDuplicate={handleDuplicateDocument}
                      onArchiveToggle={handleArchiveToggle}
                      onVersionFileChange={handleVersionFileChange}
                      onVersionNotesChange={handleVersionNotesChange}
                      onUploadVersion={handleUploadVersion}
                      onLinkJobChange={handleLinkJobChange}
                      onLinkJob={handleLinkJob}
                      onUnlinkJob={handleUnlinkJob}
                      isWorking={isLibraryWorking}
                    />
                  ))
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <StatusBanner status={status} statusId={statusId} />

            <div className="card" style={{ display: "flex", flexDirection: "column", padding: 0, overflow: "hidden" }}>
              <div className="document-preview-header">
                <div className="document-preview-topline">
                  <div>
                    <h2 style={{ marginBottom: "6px" }}>{`AI ${documentLabel} Draft`}</h2>
                    <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: 0 }}>
                      {`Generate a tailored ${documentLabel.toLowerCase()} draft from your profile plus a saved job or pasted job context.`}
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={documentType === "resume" ? "" : "btn-secondary"}
                      onClick={() => setDocumentType("resume")}
                      disabled={isBusy}
                    >
                      Resume Draft
                    </button>
                    <button
                      type="button"
                      className={documentType === "cover_letter" ? "" : "btn-secondary"}
                      onClick={() => setDocumentType("cover_letter")}
                      disabled={isBusy}
                    >
                      Cover Letter Draft
                    </button>
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(300px, 380px) minmax(0, 1fr)",
                  gap: "20px",
                  padding: "20px",
                }}
              >
                <div style={{ display: "grid", gap: "20px" }}>
                  <div className="card" style={{ display: "grid", gap: "12px" }}>
                    <div>
                      <h2 style={{ marginBottom: "6px" }}>Profile Readiness</h2>
                      <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                        The generator works best when your profile has concrete skills, experience, and education details.
                      </p>
                    </div>
                    <ProfileReadiness profile={profile} />
                    <button type="button" className="btn-secondary" onClick={() => navigate("/profile")}>
                      Update Profile
                    </button>
                  </div>

                  <div className="card" style={{ display: "grid", gap: "12px" }}>
                    <div>
                      <h2 style={{ marginBottom: "6px" }}>Job Context</h2>
                      <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                        Pick one of your tracked jobs or paste extra context for a role you have not saved yet.
                      </p>
                    </div>

                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={mode === "tracked" ? "" : "btn-secondary"}
                        onClick={() => setMode("tracked")}
                        disabled={jobs.length === 0 || isBusy}
                      >
                        Use Tracked Job
                      </button>
                      <button
                        type="button"
                        className={mode === "manual" ? "" : "btn-secondary"}
                        onClick={() => setMode("manual")}
                        disabled={isBusy}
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
                          <select
                            value={selectedJobId}
                            onChange={(event) => setSelectedJobId(event.target.value)}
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
                        <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                          We’ll use the saved role title, company, location, and contact notes as job context.
                        </p>
                      </div>
                    ) : (
                      <div style={{ display: "grid", gap: "12px" }}>
                        <label>
                          Job Title
                          <input name="job_title" value={manualContext.job_title} onChange={handleManualChange} />
                        </label>
                        <label>
                          Company
                          <input name="company" value={manualContext.company} onChange={handleManualChange} />
                        </label>
                        <label>
                          Location
                          <input name="location" value={manualContext.location} onChange={handleManualChange} />
                        </label>
                        <label>
                          Description
                          <textarea name="description" rows="4" value={manualContext.description} onChange={handleManualChange} />
                        </label>
                        <label>
                          Requirements
                          <textarea name="requirements" rows="4" value={manualContext.requirements} onChange={handleManualChange} />
                        </label>
                        <label>
                          Additional Context
                          <textarea name="additional_context" rows="4" value={manualContext.additional_context} onChange={handleManualChange} />
                        </label>
                      </div>
                    )}

                    <button type="button" onClick={handleGenerate} disabled={generateDisabled}>
                      {isGenerating ? "Generating..." : `Generate ${documentLabel}`}
                    </button>
                  </div>
                </div>

                <div className="card" style={{ display: "grid", gap: "14px" }}>
                  <div>
                    <h2 style={{ marginBottom: "6px" }}>{`${documentLabel} Workspace`}</h2>
                    <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                      Refine the draft, export it, or save it directly into your library.
                    </p>
                  </div>

                  <textarea
                    value={draftText}
                    onChange={handleDraftTextChange}
                    rows="24"
                    placeholder={`Your ${documentLabel.toLowerCase()} draft will appear here.`}
                    style={{ resize: "vertical" }}
                  />

                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <button type="button" className="btn-secondary" onClick={() => handleImproveDraft("rewrite")} disabled={isBusy}>
                      {isImproving && activeImproveAction === "rewrite" ? "Rewriting..." : "Rewrite"}
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => handleImproveDraft("professional")} disabled={isBusy}>
                      {isImproving && activeImproveAction === "professional" ? "Refining..." : "Professional"}
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => handleImproveDraft("shorten")} disabled={isBusy}>
                      {isImproving && activeImproveAction === "shorten" ? "Shortening..." : "Shorten"}
                    </button>
                    <button type="button" className="btn-secondary" onClick={() => handleImproveDraft("expand")} disabled={isBusy}>
                      {isImproving && activeImproveAction === "expand" ? "Expanding..." : "Expand"}
                    </button>
                  </div>

                  <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                    <button type="button" className="btn-secondary" onClick={handleCopy} disabled={isBusy || !draftText.trim()}>
                      Copy
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleClearDraft} disabled={isBusy || !draftText.trim()}>
                      Clear
                    </button>
                    <button type="button" className="btn-secondary" onClick={handleDownloadPdf} disabled={isBusy || !draftText.trim()}>
                      Print / PDF
                    </button>
                    <button type="button" onClick={handleSaveDraft} disabled={isBusy || !draftText.trim()}>
                      {isSaving ? "Saving..." : "Save To Library"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </PageShell>
  );
}
