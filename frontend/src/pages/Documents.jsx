import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PageShell from "../components/PageShell";
import { useAuth } from "../context/AuthContext";
import { API_BASE } from "../lib/api";

// ─── Constants ────────────────────────────────────────────────────────────────

const DOCUMENT_TYPES = [
  { value: "resume", label: "Resume" },
  { value: "cover_letter", label: "Cover Letter" },
  { value: "portfolio", label: "Portfolio" },
  { value: "certificate", label: "Certificate" },
  { value: "notes", label: "Notes" },
];

const DOCUMENT_STATUSES = ["Draft", "Ready", "Submitted", "Reference"];
const DOCUMENT_TYPE_LABELS = DOCUMENT_TYPES.reduce((acc, type) => {
  acc[type.value] = type.label;
  return acc;
}, {});

const DEFAULT_UPLOAD_FORM = {
  title: "",
  type: "resume",
  status: "Draft",
  jobId: "",
  versionNotes: "Initial upload",
};

const DEFAULT_FILTERS = {
  q: "",
  type: "all",
  status: "all",
  sortBy: "updated_at",
  sortOrder: "desc",
  view: "active",
};

const DEFAULT_MANUAL_CONTEXT = {
  job_title: "",
  company: "",
  location: "",
  description: "",
  requirements: "",
  additional_context: "",
};

// ─── Utilities ────────────────────────────────────────────────────────────────

function formatDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function parseTags(raw) {
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  if (typeof raw === "string") return raw.split(",").map((t) => t.trim()).filter(Boolean);
  return [];
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function triggerDownload(url, fileName) {
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "";
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

// ─── Shared sub-components ────────────────────────────────────────────────────

function StatusBanner({ message, isError }) {
  if (!message) return null;
  return (
    <div
      role={isError ? "alert" : "status"}
      className="card"
      style={{
        borderColor: isError
          ? "color-mix(in srgb, var(--danger) 45%, var(--border) 55%)"
          : undefined,
        background: isError
          ? "linear-gradient(180deg, color-mix(in srgb, var(--bg-card) 86%, var(--danger) 14%), var(--bg-card))"
          : "linear-gradient(180deg, color-mix(in srgb, var(--bg-card) 86%, var(--success) 14%), var(--bg-card))",
      }}
    >
      <strong style={{ color: isError ? "var(--danger)" : "var(--success)" }}>
        {isError ? "Something needs attention" : "Update saved"}
      </strong>
      <p style={{ marginTop: 8 }}>{message}</p>
    </div>
  );
}

// ─── Library: Document Card ───────────────────────────────────────────────────

function DocumentCard({
  doc,
  jobsById,
  metadataDraft,
  selectedVersionId,
  pendingLinkJobId,
  pendingVersionNotes,
  onMetadataChange,
  onSaveMetadata,
  onSelectVersion,
  onDownload,
  onOpenOriginal,
  onPreview,
  onRename,
  onDuplicate,
  onArchiveToggle,
  onVersionFileChange,
  onVersionNotesChange,
  onUploadVersion,
  onLinkJobChange,
  onLinkJob,
  onUnlinkJob,
  onPreviewOpenChange,
  isWorking,
}) {
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewResult, setPreviewResult] = useState({
    versionId: "",
    content: "",
    previewUrl: "",
    error: "",
  });
  const versions = [...(doc.versions || [])].sort((a, b) => (b.version_number || 0) - (a.version_number || 0));
  const activeVersion = versions.find((v) => v.id === selectedVersionId) || doc.current_version || versions[0];
  const linkedJobs = (doc.linked_job_ids || []).map((jid) => jobsById[jid]).filter(Boolean);
  const previewVersionId = activeVersion?.id || "";
  const previewMatchesVersion = previewResult.versionId === previewVersionId;
  const activePreviewText = activeVersion?.content || (previewMatchesVersion ? previewResult.content : "");
  const activePreviewUrl = previewMatchesVersion ? previewResult.previewUrl : "";
  const showPreviewError = !activeVersion?.content && previewMatchesVersion ? previewResult.error : "";
  const showPreviewLoading = isPreviewOpen && !activeVersion?.content && !activePreviewText && !activePreviewUrl && !showPreviewError;

  useEffect(() => {
    onPreviewOpenChange?.(isPreviewOpen);
    if (isPreviewOpen) {
      document.body.classList.add("document-preview-open");
    } else {
      document.body.classList.remove("document-preview-open");
    }
    return () => {
      document.body.classList.remove("document-preview-open");
    };
  }, [isPreviewOpen, onPreviewOpenChange]);

  useEffect(() => {
    return () => onPreviewOpenChange?.(false);
  }, [onPreviewOpenChange]);

  useEffect(() => {
    if (!isPreviewOpen) return undefined;
    function handleKeyDown(e) {
      if (e.key === "Escape") setIsPreviewOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPreviewOpen]);

  useEffect(() => {
    if (!isPreviewOpen || activeVersion?.content) {
      return undefined;
    }

    const requestVersionId = activeVersion?.id || "";
    let cancelled = false;

    onPreview(doc.id, requestVersionId)
      .then((previewData) => {
        if (!cancelled) {
          setPreviewResult({
            versionId: requestVersionId,
            content: previewData?.content || "",
            previewUrl: previewData?.preview_url || "",
            error: "",
          });
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPreviewResult({
            versionId: requestVersionId,
            content: "",
            previewUrl: "",
            error: err.message || "Could not load preview.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPreviewOpen, activeVersion?.id, activeVersion?.content, doc.id, onPreview]);

  return (
    <article className="document-card">
      <div className="document-card-main">
        <div className="document-card-title-block">
          <div className="document-card-badges">
            <span>{DOCUMENT_TYPE_LABELS[doc.document_type] || "Document"}</span>
            <span>{doc.status || "Draft"}</span>
            {doc.is_archived && <span>Archived</span>}
          </div>
          <h2>{doc.title}</h2>
          <div className="document-card-meta">
            <span>Updated {formatDate(doc.updated_at)}</span>
            <span>{doc.version_count || 0} version{doc.version_count === 1 ? "" : "s"}</span>
            <span>{linkedJobs.length || 0} linked job{linkedJobs.length === 1 ? "" : "s"}</span>
          </div>
          {doc.tags?.length > 0 && (
            <div className="document-tag-row">
              {doc.tags.map((tag) => (
                <span key={`${doc.id}-${tag}`}>#{tag}</span>
              ))}
            </div>
          )}
        </div>

        <div className="document-card-actions">
          <button type="button" className="btn-secondary" onClick={() => setIsPreviewOpen(true)} disabled={!activeVersion}>
            View
          </button>
          <button type="button" onClick={() => onDownload(doc.id, activeVersion?.id)} disabled={isWorking || !activeVersion}>
            Download
          </button>
          <button type="button" className="btn-secondary" onClick={() => onRename(doc)} disabled={isWorking}>
            Rename
          </button>
          <button type="button" className="btn-secondary" onClick={() => onDuplicate(doc.id)} disabled={isWorking}>
            Duplicate
          </button>
          <button type="button" className="btn-secondary" onClick={() => onArchiveToggle(doc)} disabled={isWorking}>
            {doc.is_archived ? "Restore" : "Archive"}
          </button>
        </div>
      </div>

      <div className="document-version-bar">
        <label>
          Version
          <select
            value={activeVersion?.id || ""}
            onChange={(e) => onSelectVersion(doc.id, e.target.value)}
            disabled={versions.length === 0}
          >
            {versions.length === 0 ? (
              <option value="">No versions</option>
            ) : (
              versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {`v${v.version_number} - ${formatDate(v.created_at)}`}
                </option>
              ))
            )}
          </select>
        </label>
        <div className="document-version-summary">
          <strong>{activeVersion?.file_name || "No file attached"}</strong>
          <span>{activeVersion?.notes || "No notes for this version."}</span>
        </div>
      </div>

      <div className="document-card-details">
        <details>
          <summary>Details</summary>
          <div className="document-detail-grid">
          <label>
            Type
            <select
              value={metadataDraft?.document_type || doc.document_type || "resume"}
              onChange={(e) => onMetadataChange(doc.id, "document_type", e.target.value)}
            >
              {DOCUMENT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select
              value={metadataDraft?.status || doc.status || "Draft"}
              onChange={(e) => onMetadataChange(doc.id, "status", e.target.value)}
            >
              {DOCUMENT_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
            <button type="button" className="btn-secondary" onClick={() => onSaveMetadata(doc.id)} disabled={isWorking}>
              Save Details
            </button>
          </div>
        </details>

        <details>
          <summary>Jobs & New Version</summary>
          <div className="document-detail-grid">
          <label>
            Link To Job
            <select value={pendingLinkJobId || ""} onChange={(e) => onLinkJobChange(doc.id, e.target.value)}>
              <option value="">Choose a job</option>
              {Object.values(jobsById).map((job) => (
                <option key={job.id} value={job.id}>{job.title} at {job.company}</option>
              ))}
            </select>
          </label>
          <button type="button" className="btn-secondary" onClick={() => onLinkJob(doc.id)} disabled={isWorking || !pendingLinkJobId}>
              Link Job
          </button>
            <div className="document-linked-jobs">
            {(doc.linked_job_ids || []).length === 0 ? (
                <span>Not linked to any job.</span>
            ) : (
              doc.linked_job_ids.map((jid) => (
                <button
                  key={jid}
                  type="button"
                  className="btn-secondary"
                  onClick={() => onUnlinkJob(doc.id, jid)}
                  disabled={isWorking}
                >
                  {jobsById[jid] ? `${jobsById[jid].title} ×` : `Job ${jid} ×`}
                </button>
              ))
            )}
          </div>

            <div className="document-version-upload">
              <strong>Upload New Version</strong>
            <input type="file" accept=".pdf,.docx,.txt" onChange={(e) => onVersionFileChange(doc.id, e.target.files?.[0] || null)} />
            <input
              value={pendingVersionNotes || ""}
              onChange={(e) => onVersionNotesChange(doc.id, e.target.value)}
              placeholder="What changed in this version?"
            />
            <button type="button" className="btn-secondary" onClick={() => onUploadVersion(doc.id)} disabled={isWorking}>
              Upload Version
            </button>
          </div>
        </div>
        </details>
      </div>

      {isPreviewOpen && (
        <div className="document-preview-modal" role="dialog" aria-modal="true" aria-labelledby={`document-preview-title-${doc.id}`}>
          <div className="document-preview-backdrop" onClick={() => setIsPreviewOpen(false)} />
          <div className="document-preview-dialog">
            <div className="document-preview-modal-header">
              <div>
                <h2 id={`document-preview-title-${doc.id}`}>{doc.title}</h2>
                <p>
                  {activeVersion?.file_name || "Selected version"} · Updated {formatDate(activeVersion?.created_at || doc.updated_at)}
                </p>
              </div>
              <button type="button" className="document-preview-close" onClick={() => setIsPreviewOpen(false)} aria-label="Close preview">
                ×
              </button>
            </div>

            <div className="document-preview-body">
              {activePreviewText ? (
                <pre>{activePreviewText}</pre>
              ) : activePreviewUrl ? (
                <div className="document-preview-embed-wrap">
                  <object
                    data={activePreviewUrl}
                    type="application/pdf"
                    className="document-preview-embed"
                    aria-label={`Preview ${doc.title}`}
                  >
                    <iframe
                      title={`Preview ${doc.title}`}
                      src={activePreviewUrl}
                      className="document-preview-embed"
                    />
                  </object>
                </div>
              ) : showPreviewLoading ? (
                <p className="document-preview-empty">Converting document to text preview...</p>
              ) : showPreviewError ? (
                <p className="document-preview-empty">{showPreviewError}</p>
              ) : (
                <p className="document-preview-empty">
                  Text preview is not available for this version. Download the original file to view it.
                </p>
              )}
            </div>

            <div className="document-preview-footer">
              <button type="button" className="btn-secondary" onClick={() => setIsPreviewOpen(false)}>
                Close
              </button>
              {activeVersion?.file_path ? (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onOpenOriginal(doc.id, activeVersion?.id)}
                  disabled={isWorking || !activeVersion}
                >
                  Open Original
                </button>
              ) : null}
              <button type="button" onClick={() => onDownload(doc.id, activeVersion?.id)} disabled={isWorking || !activeVersion}>
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

// ─── Upload Tab ───────────────────────────────────────────────────────────────

function UploadTab({ token, jobs, onUploaded }) {
  const [uploadForm, setUploadForm] = useState(DEFAULT_UPLOAD_FORM);
  const [uploadFile, setUploadFile] = useState(null);
  const [isWorking, setIsWorking] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [statusError, setStatusError] = useState(false);

  function showStatus(message, isError = false) {
    setStatusMsg(message);
    setStatusError(isError);
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!uploadFile) return showStatus("Choose a file before uploading.", true);

    setIsWorking(true);
    showStatus("");
    const form = new FormData();
    form.append("file", uploadFile);
    form.append("title", uploadForm.title);
    form.append("type", uploadForm.type);
    form.append("status", uploadForm.status);
    form.append("tags", "");
    form.append("version_notes", uploadForm.versionNotes);
    if (uploadForm.jobId) form.append("job_id", uploadForm.jobId);

    try {
      const res = await fetch(`${API_BASE}/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Upload failed.");
      setUploadForm(DEFAULT_UPLOAD_FORM);
      setUploadFile(null);
      showStatus(data.message || "Document uploaded.");
      onUploaded();
    } catch (err) {
      showStatus(err.message || "Upload failed.", true);
    } finally {
      setIsWorking(false);
    }
  }

  return (
    <div className="documents-library">
      <StatusBanner message={statusMsg} isError={statusError} />

      <form className="card documents-upload-card" onSubmit={handleUpload}>
        <div className="documents-section-heading">
          <h2 style={{ marginBottom: 6 }}>Upload To Library</h2>
          <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
            Add a resume, cover letter, portfolio, certificate, or note to your reusable library.
          </p>
        </div>

        <div className="documents-upload-grid">
          <label>
            Title
            <input
              value={uploadForm.title}
              onChange={(e) => setUploadForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="Spring Resume v2"
              required
            />
          </label>

          <label>
            Type
            <select value={uploadForm.type} onChange={(e) => setUploadForm((p) => ({ ...p, type: e.target.value }))}>
              {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>

          <label>
            Status
            <select value={uploadForm.status} onChange={(e) => setUploadForm((p) => ({ ...p, status: e.target.value }))}>
              {DOCUMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>

          <label>
            Link To Job
            <select value={uploadForm.jobId} onChange={(e) => setUploadForm((p) => ({ ...p, jobId: e.target.value }))}>
              <option value="">No job link</option>
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>{job.title} at {job.company}</option>
              ))}
            </select>
          </label>

          <label>
            Version Note
            <input
              value={uploadForm.versionNotes}
              onChange={(e) => setUploadForm((p) => ({ ...p, versionNotes: e.target.value }))}
              placeholder="Initial upload"
            />
          </label>

          <label>
            File
            <input type="file" accept=".pdf,.docx,.txt" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} />
          </label>
        </div>

        <div className="documents-upload-actions">
          <button type="submit" disabled={isWorking}>{isWorking ? "Uploading..." : "Upload Document"}</button>
        </div>
      </form>
    </div>
  );
}

// ─── Library Tab ──────────────────────────────────────────────────────────────

function LibraryTab({ token, jobsById }) {
  const [documents, setDocuments] = useState([]);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [statusError, setStatusError] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  // Per-document UI state
  const [metadataDrafts, setMetadataDrafts] = useState({});
  const [selectedVersions, setSelectedVersions] = useState({});
  const [pendingVersionFiles, setPendingVersionFiles] = useState({});
  const [pendingVersionNotes, setPendingVersionNotes] = useState({});
  const [pendingLinkJobs, setPendingLinkJobs] = useState({});
  const [isAnyPreviewOpen, setIsAnyPreviewOpen] = useState(false);

  function showStatus(message, isError = false) {
    setStatusMsg(message);
    setStatusError(isError);
  }

  function refresh() {
    setRefreshKey((k) => k + 1);
  }

  // Fetch documents whenever filters or refreshKey changes
  useEffect(() => {
    const ctrl = new AbortController();
    async function fetchDocuments() {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (filters.q.trim()) params.set("q", filters.q.trim());
        if (filters.type !== "all") params.set("type", filters.type);
        if (filters.status !== "all") params.set("status", filters.status);
        params.set("sort_by", filters.sortBy);
        params.set("sort_order", filters.sortOrder);
        if (filters.view === "archived") params.set("archived_only", "true");

        const res = await fetch(`${API_BASE}/documents?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: ctrl.signal,
        });
        const data = res.ok ? await res.json() : [];
        setDocuments(Array.isArray(data) ? data : []);
      } catch (err) {
        if (err.name !== "AbortError") showStatus("Could not load documents.", true);
      } finally {
        if (!ctrl.signal.aborted) setIsLoading(false);
      }
    }
    if (token) fetchDocuments();
    return () => ctrl.abort();
  }, [token, filters.q, filters.type, filters.status, filters.sortBy, filters.sortOrder, filters.view, refreshKey]);

  // Sync per-document draft state when list changes
  useEffect(() => {
    setMetadataDrafts((prev) => {
      const next = {};
      documents.forEach((doc) => {
        next[doc.id] = prev[doc.id] ?? {
          document_type: doc.document_type || "resume",
          status: doc.status || "Draft",
          tags: (doc.tags || []).join(", "),
        };
      });
      return next;
    });
    setSelectedVersions((prev) => {
      const next = { ...prev };
      documents.forEach((doc) => {
        if (!next[doc.id]) next[doc.id] = doc.current_version_id || "";
      });
      return next;
    });
  }, [documents]);

  // ── Metadata ─────────────────────────────────────────────────────────────────
  function handleMetadataChange(docId, field, value) {
    setMetadataDrafts((prev) => ({ ...prev, [docId]: { ...(prev[docId] || {}), [field]: value } }));
  }

  async function handleSaveMetadata(docId) {
    const draft = metadataDrafts[docId];
    if (!draft) return;
    setIsWorking(true);
    showStatus("");
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/metadata`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ document_type: draft.document_type, status: draft.status, tags: parseTags(draft.tags) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not save metadata.");
      showStatus(data.message || "Metadata saved.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Could not save metadata.", true);
    } finally {
      setIsWorking(false);
    }
  }

  // ── Rename ───────────────────────────────────────────────────────────────────
  async function handleRename(doc) {
    const newTitle = window.prompt("New document title:", doc.title || "");
    if (!newTitle || newTitle.trim() === doc.title) return;
    setIsWorking(true);
    showStatus("");
    try {
      const res = await fetch(`${API_BASE}/documents/${doc.id}/rename`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ title: newTitle.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Rename failed.");
      showStatus(data.message || "Document renamed.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Rename failed.", true);
    } finally {
      setIsWorking(false);
    }
  }

  // ── Duplicate ────────────────────────────────────────────────────────────────
  async function handleDuplicate(docId) {
    setIsWorking(true);
    showStatus("");
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/duplicate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Duplicate failed.");
      showStatus(data.message || "Document duplicated.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Duplicate failed.", true);
    } finally {
      setIsWorking(false);
    }
  }

  // ── Archive / Restore ────────────────────────────────────────────────────────
  async function handleArchiveToggle(doc) {
    const action = doc.is_archived ? "restore" : "archive";
    setIsWorking(true);
    showStatus("");
    try {
      const res = await fetch(`${API_BASE}/documents/${doc.id}/${action}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not update archive status.");
      showStatus(data.message || "Done.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Could not update archive status.", true);
    } finally {
      setIsWorking(false);
    }
  }

  // ── Download ─────────────────────────────────────────────────────────────────
  async function handleDownload(docId, versionId) {
    setIsWorking(true);
    showStatus("");
    try {
      const qs = versionId ? `?version_id=${encodeURIComponent(versionId)}` : "";
      const res = await fetch(`${API_BASE}/documents/${docId}/download${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Download failed.");
      triggerDownload(data.download_url, data.file_name);
      showStatus("Download started.");
    } catch (err) {
      showStatus(err.message || "Download failed.", true);
    } finally {
      setIsWorking(false);
    }
  }

  async function handleOpenOriginal(docId, versionId) {
    setIsWorking(true);
    showStatus("");
    try {
      const params = new URLSearchParams();
      if (versionId) params.set("version_id", versionId);
      params.set("inline", "true");
      const res = await fetch(`${API_BASE}/documents/${docId}/download?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not open original file.");
      window.open(data.download_url, "_blank", "noopener,noreferrer");
    } catch (err) {
      showStatus(err.message || "Could not open original file.", true);
    } finally {
      setIsWorking(false);
    }
  }

  const handlePreview = useCallback(async (docId, versionId) => {
    const qs = versionId ? `?version_id=${encodeURIComponent(versionId)}` : "";
    const res = await fetch(`${API_BASE}/documents/${docId}/preview${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Preview failed.");
    return data;
  }, [token]);

  // ── Version upload ───────────────────────────────────────────────────────────
  async function handleUploadVersion(docId) {
    const file = pendingVersionFiles[docId];
    if (!file) return showStatus("Choose a file before uploading a new version.", true);
    setIsWorking(true);
    showStatus("");
    const form = new FormData();
    form.append("file", file);
    form.append("notes", pendingVersionNotes[docId] || "Uploaded a new version");
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/versions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Version upload failed.");
      setPendingVersionFiles((prev) => ({ ...prev, [docId]: null }));
      setPendingVersionNotes((prev) => ({ ...prev, [docId]: "" }));
      showStatus(data.message || "Version uploaded.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Version upload failed.", true);
    } finally {
      setIsWorking(false);
    }
  }

  // ── Job linking ──────────────────────────────────────────────────────────────
  async function handleLinkJob(docId) {
    const jobId = pendingLinkJobs[docId];
    if (!jobId) return;
    setIsWorking(true);
    showStatus("");
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ job_id: Number(jobId) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not link document.");
      setPendingLinkJobs((prev) => ({ ...prev, [docId]: "" }));
      showStatus(data.message || "Document linked.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Could not link document.", true);
    } finally {
      setIsWorking(false);
    }
  }

  async function handleUnlinkJob(docId, jobId) {
    setIsWorking(true);
    showStatus("");
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/unlink`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ job_id: Number(jobId) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Could not unlink document.");
      showStatus(data.message || "Document unlinked.");
      refresh();
    } catch (err) {
      showStatus(err.message || "Could not unlink document.", true);
    } finally {
      setIsWorking(false);
    }
  }

  function setFilter(field, value) {
    setFilters((prev) => ({ ...prev, [field]: value }));
  }

  return (
    <div className={`documents-library ${isAnyPreviewOpen ? "preview-open" : ""}`}>
      <StatusBanner message={statusMsg} isError={statusError} />

      <div className="documents-results">
        <div className="card documents-filter-card">
          <div className="documents-section-heading">
            <h2 style={{ marginBottom: 0 }}>Library</h2>
            <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
              Search, sort, and open a document when you need to update details or versions.
            </p>
          </div>

          <div className="documents-filter-grid">
              <label>
                Search
                <input value={filters.q} onChange={(e) => setFilter("q", e.target.value)} placeholder="Title, company..." />
              </label>
              <label>
                Type
                <select value={filters.type} onChange={(e) => setFilter("type", e.target.value)}>
                  <option value="all">All types</option>
                  {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label>
                Status
                <select value={filters.status} onChange={(e) => setFilter("status", e.target.value)}>
                  <option value="all">All statuses</option>
                  {DOCUMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label>
                Sort By
                <select value={filters.sortBy} onChange={(e) => setFilter("sortBy", e.target.value)}>
                  <option value="updated_at">Updated date</option>
                  <option value="title">Title</option>
                  <option value="status">Status</option>
                  <option value="type">Type</option>
                </select>
              </label>
              <label>
                Order
                <select value={filters.sortOrder} onChange={(e) => setFilter("sortOrder", e.target.value)}>
                  <option value="desc">Newest first</option>
                  <option value="asc">Oldest first</option>
                </select>
              </label>
            </div>

          <div className="documents-view-actions">
              <button type="button" className={filters.view === "active" ? "" : "btn-secondary"} onClick={() => setFilter("view", "active")}>
                Active Library
              </button>
              <button type="button" className={filters.view === "archived" ? "" : "btn-secondary"} onClick={() => setFilter("view", "archived")}>
                Archived
              </button>
              <button type="button" className="btn-secondary" onClick={() => setFilters(DEFAULT_FILTERS)}>
                Reset Filters
              </button>
            </div>
          </div>

          {isLoading ? (
            <div className="card"><p style={{ color: "var(--text-muted)" }}>Loading your document library...</p></div>
          ) : documents.length === 0 ? (
            <div className="card">
              <p style={{ color: "var(--text-muted)" }}>
                {filters.view === "archived" ? "No archived documents." : "No documents match your current filters."}
              </p>
            </div>
          ) : (
            documents.map((doc) => (
              <DocumentCard
                key={doc.id}
                doc={doc}
                jobsById={jobsById}
                metadataDraft={metadataDrafts[doc.id]}
                selectedVersionId={selectedVersions[doc.id]}
                pendingLinkJobId={pendingLinkJobs[doc.id]}
                pendingVersionNotes={pendingVersionNotes[doc.id]}
                onMetadataChange={handleMetadataChange}
                onSaveMetadata={handleSaveMetadata}
                onSelectVersion={(id, vid) => setSelectedVersions((p) => ({ ...p, [id]: vid }))}
                onDownload={handleDownload}
                onOpenOriginal={handleOpenOriginal}
                onPreview={handlePreview}
                onRename={handleRename}
                onDuplicate={handleDuplicate}
                onArchiveToggle={handleArchiveToggle}
                onVersionFileChange={(id, f) => setPendingVersionFiles((p) => ({ ...p, [id]: f }))}
                onVersionNotesChange={(id, v) => setPendingVersionNotes((p) => ({ ...p, [id]: v }))}
                onUploadVersion={handleUploadVersion}
                onLinkJobChange={(id, v) => setPendingLinkJobs((p) => ({ ...p, [id]: v }))}
                onLinkJob={handleLinkJob}
                onUnlinkJob={handleUnlinkJob}
                onPreviewOpenChange={setIsAnyPreviewOpen}
                isWorking={isWorking}
              />
            ))
          )}
      </div>
    </div>
  );
}

// ─── AI Studio Tab ────────────────────────────────────────────────────────────

function StudioTab({ token, jobs, profile, onSaved }) {
  const navigate = useNavigate();
  const [docType, setDocType] = useState("resume");
  const [mode, setMode] = useState(jobs.length > 0 ? "tracked" : "manual");
  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id ? String(jobs[0].id) : "");
  const [manualCtx, setManualCtx] = useState(DEFAULT_MANUAL_CONTEXT);
  const [draft, setDraft] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isImproving, setIsImproving] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [activeAction, setActiveAction] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [statusError, setStatusError] = useState(false);

  const isBusy = isGenerating || isImproving || isSaving;
  const label = docType === "resume" ? "Resume" : "Cover Letter";
  const profileStats = [
    { label: "Skills", count: profile.skills?.length || 0 },
    { label: "Experience", count: profile.experiences?.length || 0 },
    { label: "Education", count: profile.educations?.length || 0 },
  ];

  function showStatus(message, isError = false) {
    setStatusMsg(message);
    setStatusError(isError);
  }

  const generateDisabled =
    isBusy ||
    (mode === "tracked" ? !selectedJobId : !manualCtx.job_title.trim() || !manualCtx.company.trim());

  async function handleGenerate() {
    setIsGenerating(true);
    showStatus("");
    setDraft("");
    const body = mode === "tracked" ? { tracked_job_id: Number(selectedJobId) } : manualCtx;
    const endpoint = docType === "resume" ? "resume-draft" : "cover-letter-draft";
    try {
      const res = await fetch(`${API_BASE}/documents/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Generation failed.");
      setDraft(data.resume_draft || data.cover_letter_draft || "");
      showStatus(`${label} draft generated.`);
    } catch (err) {
      showStatus(err.message || "Generation failed.", true);
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleImprove(action) {
    if (!draft.trim()) return showStatus("Generate a draft first.", true);
    setIsImproving(true);
    setActiveAction(action);
    showStatus("");
    const body = {
      document_type: docType,
      current_draft: draft,
      action,
      ...(mode === "tracked" ? { tracked_job_id: Number(selectedJobId) } : manualCtx),
    };
    try {
      const res = await fetch(`${API_BASE}/documents/improve-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Improvement failed.");
      setDraft(data.improved_draft || draft);
      const labels = { rewrite: "rewritten", professional: "made professional", shorten: "shortened", expand: "expanded" };
      showStatus(`Draft ${labels[action] || "updated"}.`);
    } catch (err) {
      showStatus(err.message || "Improvement failed.", true);
    } finally {
      setIsImproving(false);
      setActiveAction("");
    }
  }

  async function handleSave() {
    if (!draft.trim()) return showStatus("Generate a draft before saving.", true);
    setIsSaving(true);
    showStatus("");
    const body = {
      document_type: docType,
      current_draft: draft,
      ...(mode === "tracked" ? { tracked_job_id: Number(selectedJobId) } : manualCtx),
    };
    try {
      const res = await fetch(`${API_BASE}/documents/save-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Save failed.");
      showStatus(data.message || "Draft saved to library.");
      onSaved();
    } catch (err) {
      showStatus(err.message || "Save failed.", true);
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(draft);
      showStatus("Copied to clipboard.");
    } catch {
      showStatus("Copy failed — select and copy the text manually.", true);
    }
  }

  function handlePrint() {
    if (!draft.trim()) return showStatus("Generate a draft first.", true);
    const win = window.open("", "_blank", "width=900,height=1200");
    if (!win) return showStatus("Pop-ups are blocked. Allow pop-ups to print.", true);
    win.document.write(`<!DOCTYPE html><html><head><title>${label}</title>
      <style>body{font-family:'Times New Roman',serif;margin:0;background:#f3f4f6}
      .page{max-width:8.5in;margin:24px auto;background:#fff;padding:.7in;box-shadow:0 8px 24px rgba(0,0,0,.12)}
      pre{white-space:pre-wrap;word-wrap:break-word;font-size:12pt;line-height:1.45;margin:0;font-family:inherit}
      @media print{body{background:#fff}.page{margin:0;max-width:none;box-shadow:none;padding:.5in}}</style>
      </head><body><div class="page"><pre>${escapeHtml(draft)}</pre></div></body></html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <StatusBanner message={statusMsg} isError={statusError} />

      <div className="card" style={{ display: "flex", flexDirection: "column", padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "20px 20px 0", display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2 style={{ marginBottom: 6 }}>AI Draft Studio</h2>
            <p style={{ color: "var(--text-muted)", fontSize: 14, marginBottom: 0 }}>
              Generate tailored {label.toLowerCase()} drafts from your profile and a saved or pasted job.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className={docType === "resume" ? "" : "btn-secondary"} onClick={() => setDocType("resume")} disabled={isBusy}>
              Resume Draft
            </button>
            <button type="button" className={docType === "cover_letter" ? "" : "btn-secondary"} onClick={() => setDocType("cover_letter")} disabled={isBusy}>
              Cover Letter Draft
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(300px, 380px) minmax(0, 1fr)", gap: 20, padding: 20 }}>
          {/* Left panel */}
          <div style={{ display: "grid", gap: 20 }}>
            {/* Profile readiness */}
            <div className="card" style={{ display: "grid", gap: 12 }}>
              <div>
                <h2 style={{ marginBottom: 6 }}>Profile Readiness</h2>
                <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                  The AI works best when your profile has skills, experience, and education filled in.
                </p>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12 }}>
                {profileStats.map((s) => (
                  <div key={s.label} className="document-stat-card">
                    <div style={{ color: "var(--text-muted)", fontSize: 13 }}>{s.label}</div>
                    <div style={{ fontSize: 24, fontWeight: 700, color: "var(--text-strong)" }}>{s.count}</div>
                  </div>
                ))}
              </div>
              <button type="button" className="btn-secondary" onClick={() => navigate("/profile")}>Update Profile</button>
            </div>

            {/* Job context */}
            <div className="card" style={{ display: "grid", gap: 12 }}>
              <div>
                <h2 style={{ marginBottom: 6 }}>Job Context</h2>
                <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                  Pick a tracked job or paste details for a role you have not saved yet.
                </p>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className={mode === "tracked" ? "" : "btn-secondary"} onClick={() => setMode("tracked")} disabled={jobs.length === 0 || isBusy}>
                  Tracked Job
                </button>
                <button type="button" className={mode === "manual" ? "" : "btn-secondary"} onClick={() => setMode("manual")} disabled={isBusy}>
                  Paste Details
                </button>
              </div>

              {mode === "tracked" ? (
                <label>
                  Saved Job
                  <select value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                    {jobs.length === 0 ? (
                      <option value="">No saved jobs</option>
                    ) : (
                      jobs.map((j) => <option key={j.id} value={j.id}>{j.title} at {j.company}</option>)
                    )}
                  </select>
                </label>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {[["job_title", "Job Title"], ["company", "Company"], ["location", "Location"]].map(([name, lbl]) => (
                    <label key={name}>
                      {lbl}
                      <input name={name} value={manualCtx[name]} onChange={(e) => setManualCtx((p) => ({ ...p, [name]: e.target.value }))} />
                    </label>
                  ))}
                  {[["description", "Job Description"], ["requirements", "Requirements"], ["additional_context", "Additional Context"]].map(([name, lbl]) => (
                    <label key={name}>
                      {lbl}
                      <textarea name={name} rows={3} value={manualCtx[name]} onChange={(e) => setManualCtx((p) => ({ ...p, [name]: e.target.value }))} />
                    </label>
                  ))}
                </div>
              )}

              <button type="button" onClick={handleGenerate} disabled={generateDisabled}>
                {isGenerating ? "Generating..." : `Generate ${label}`}
              </button>
            </div>
          </div>

          {/* Right panel — workspace */}
          <div className="card" style={{ display: "grid", gap: 14 }}>
            <div>
              <h2 style={{ marginBottom: 6 }}>{label} Workspace</h2>
              <p style={{ color: "var(--text-muted)", fontSize: 14 }}>
                Edit the draft below, then export or save it to your library.
              </p>
            </div>

            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={22}
              placeholder={`Your ${label.toLowerCase()} draft will appear here.`}
              style={{ resize: "vertical" }}
            />

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {[
                { action: "rewrite", label: "Rewrite" },
                { action: "professional", label: "Professional" },
                { action: "shorten", label: "Shorten" },
                { action: "expand", label: "Expand" },
              ].map(({ action, label: btnLabel }) => (
                <button key={action} type="button" className="btn-secondary" onClick={() => handleImprove(action)} disabled={isBusy}>
                  {isImproving && activeAction === action ? `${btnLabel}ing...` : btnLabel}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="button" className="btn-secondary" onClick={handleCopy} disabled={isBusy || !draft.trim()}>Copy</button>
              <button type="button" className="btn-secondary" onClick={() => setDraft("")} disabled={isBusy || !draft.trim()}>Clear</button>
              <button type="button" className="btn-secondary" onClick={handlePrint} disabled={isBusy || !draft.trim()}>Print / PDF</button>
              <button type="button" onClick={handleSave} disabled={isBusy || !draft.trim()}>
                {isSaving ? "Saving..." : "Save To Library"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Page root ────────────────────────────────────────────────────────────────

export default function Documents() {
  const { token } = useAuth();
  const [activeTab, setActiveTab] = useState("library");
  const [jobs, setJobs] = useState([]);
  const [profile, setProfile] = useState({ skills: [], experiences: [], educations: [] });
  const [libraryKey, setLibraryKey] = useState(0);

  const jobsById = useMemo(
    () => jobs.reduce((acc, j) => { acc[j.id] = j; return acc; }, {}),
    [jobs]
  );

  // Load profile and jobs once on mount
  useEffect(() => {
    if (!token) return;
    const ctrl = new AbortController();
    async function load() {
      try {
        const [pRes, jRes] = await Promise.all([
          fetch(`${API_BASE}/profile`, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal }),
          fetch(`${API_BASE}/jobs`, { headers: { Authorization: `Bearer ${token}` }, signal: ctrl.signal }),
        ]);
        const pData = pRes.ok ? await pRes.json() : {};
        const jData = jRes.ok ? await jRes.json() : [];
        setProfile({
          skills: Array.isArray(pData.skills) ? pData.skills : [],
          experiences: Array.isArray(pData.experiences) ? pData.experiences : [],
          educations: Array.isArray(pData.educations) ? pData.educations : [],
        });
        setJobs(Array.isArray(jData) ? jData : []);
      } catch (err) {
        if (err.name !== "AbortError") console.error("Failed to load context:", err);
      }
    }
    load();
    return () => ctrl.abort();
  }, [token]);

  function handleDraftSaved() {
    setActiveTab("library");
    setLibraryKey((k) => k + 1);
  }

  function handleUploadSaved() {
    setLibraryKey((k) => k + 1);
  }

  return (
    <PageShell
      title="Documents"
      subtitle="Manage your document library, track versions, link artifacts to jobs, and generate AI drafts."
      maxWidth="1200px"
    >
      <div style={{ display: "grid", gap: 20 }}>
        {/* Tab switcher */}
        <div className="card" style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }} role="tablist">
          <button type="button" className={activeTab === "library" ? "" : "btn-secondary"} onClick={() => setActiveTab("library")} aria-pressed={activeTab === "library"}>
            Library
          </button>
          <button type="button" className={activeTab === "upload" ? "" : "btn-secondary"} onClick={() => setActiveTab("upload")} aria-pressed={activeTab === "upload"}>
            Upload
          </button>
          <button type="button" className={activeTab === "studio" ? "" : "btn-secondary"} onClick={() => setActiveTab("studio")} aria-pressed={activeTab === "studio"}>
            AI Draft Studio
          </button>
        </div>

        {activeTab === "library" ? (
          <LibraryTab key={libraryKey} token={token} jobsById={jobsById} />
        ) : activeTab === "upload" ? (
          <UploadTab token={token} jobs={jobs} onUploaded={handleUploadSaved} />
        ) : (
          <StudioTab token={token} jobs={jobs} profile={profile} onSaved={handleDraftSaved} />
        )}
      </div>
    </PageShell>
  );
}
