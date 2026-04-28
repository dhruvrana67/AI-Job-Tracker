import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE } from "../lib/api";

const defaultForm = {
  title: "",
  company: "",
  location: "",
  stage: "Saved",
  activity_date: "",
  deadline: "",
  job_details: "",
  job_requirements: "",
  contact_notes: "",
  response_status: "Not tracked",
  response_date: "",
  interview_round: "",
  interview_type: "",
  interview_date: "",
  interviewer_name: "",
  interview_location: "",
  interview_notes: "",
  company_research_prompt: "",
  company_research_notes: "",
  interview_prep_notes: "",
  interview_story_bank: "",
  interview_questions_to_ask: "",
  follow_up_status: "Not tracked",
  follow_up_date: "",
  follow_up_notes: "",
  reminder_status: "Not tracked",
  reminder_date: "",
};

const RESEARCH_CONTEXT_LIMIT = 600;
const RESEARCH_PROMPT_SUGGESTIONS = [
  {
    label: "Company priorities",
    prompt: "Find the company's current priorities and how this role supports them.",
  },
  {
    label: "Talking points",
    prompt: "Prepare interview talking points that connect my experience to this role.",
  },
  {
    label: "Questions to ask",
    prompt: "Suggest thoughtful questions to ask the hiring manager.",
  },
  {
    label: "Risks to understand",
    prompt: "Identify business or technical risks I should understand before interviewing.",
  },
];

function formatDocumentType(value) {
  return (value || "document")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getLibraryVisibility(document) {
  if (document?.library_visibility) {
    return document.library_visibility;
  }

  return document?.is_archived ? "archived" : "active";
}

function formatLibraryVisibility(document) {
  return getLibraryVisibility(document) === "archived"
    ? "Archived library"
    : "Active library";
}

function isDocumentVisibleInLibrary(document) {
  if (typeof document?.is_visible_in_library === "boolean") {
    return document.is_visible_in_library;
  }

  return getLibraryVisibility(document) === "active";
}

function isDocumentAvailableForJob(document, jobId) {
  return (
    isDocumentVisibleInLibrary(document) &&
    !(document.linked_job_ids || []).includes(Number(jobId))
  );
}

function formatDateTime(value) {
  if (!value) {
    return "";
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

function getEventLabel(event) {
  if (event.event_type === "STAGE_CHANGE" || (!event.event_type && event.new_stage)) {
    return {
      title: `Moved to ${event.new_stage}`,
      subtitle: `${formatDateTime(event.created_at)} • From ${event.old_stage || "None"}`,
    };
  }

  if (event.event_type === "RESPONSE_STATUS") {
    return {
      title: `Response status updated to ${event.new_stage || "Not tracked"}`,
      subtitle: `${formatDateTime(event.created_at)} • From ${event.old_stage || "Not tracked"}`,
    };
  }

  if (event.event_type === "INTERVIEW_SCHEDULED") {
    return {
      title: "Interview scheduled",
      subtitle: `${formatDateTime(event.created_at)} • ${event.new_stage || "Date updated"}`,
    };
  }

  if (event.event_type === "FOLLOW_UP_STATUS") {
    return {
      title: `Follow-up status updated to ${event.new_stage || "Not tracked"}`,
      subtitle: `${formatDateTime(event.created_at)} • From ${event.old_stage || "Not tracked"}`,
    };
  }

  if (event.event_type === "REMINDER_STATUS") {
    return {
      title: `Reminder status updated to ${event.new_stage || "Not tracked"}`,
      subtitle: `${formatDateTime(event.created_at)} • From ${event.old_stage || "Not tracked"}`,
    };
  }

  if (event.event_type === "ARCHIVED") {
    return {
      title: "Job archived",
      subtitle: formatDateTime(event.created_at),
    };
  }

  if (event.event_type === "RESTORED") {
    return {
      title: "Job restored",
      subtitle: formatDateTime(event.created_at),
    };
  }

  return {
    title: "Update recorded",
    subtitle: formatDateTime(event.created_at),
  };
}

export default function JobDetail() {
  const { id } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState(defaultForm);
  const [events, setEvents] = useState([]);
  const [linkedDocuments, setLinkedDocuments] = useState([]);
  const [libraryDocuments, setLibraryDocuments] = useState([]);
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [documentSearch, setDocumentSearch] = useState("");
  const [documentTypeFilter, setDocumentTypeFilter] = useState("all");
  const [documentStatus, setDocumentStatus] = useState("");
  const [researchStatus, setResearchStatus] = useState("");
  const [selectedVersions, setSelectedVersions] = useState({});
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isGeneratingResearch, setIsGeneratingResearch] = useState(false);
  const [isSavingResearch, setIsSavingResearch] = useState(false);
  const [isGeneratingPrep, setIsGeneratingPrep] = useState(false);
  const [isLinkingDocument, setIsLinkingDocument] = useState(false);
  const [prepStatus, setPrepStatus] = useState("");

  const normalizeJob = (jobData) => ({
    ...defaultForm,
    ...jobData,
    response_status: jobData?.response_status || "Not tracked",
    follow_up_status: jobData?.follow_up_status || "Not tracked",
    reminder_status: jobData?.reminder_status || "Not tracked",
    company_research_prompt: jobData?.company_research_prompt || "",
    company_research_notes: jobData?.company_research_notes || "",
    interview_prep_notes: jobData?.interview_prep_notes || "",
    interview_story_bank: jobData?.interview_story_bank || "",
    interview_questions_to_ask: jobData?.interview_questions_to_ask || "",
  });

  const fetchJobData = useCallback(async (signal) => {
    if (!id || !token) {
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      const [jobRes, eventRes, linkedDocsRes, libraryDocsRes] = await Promise.all([
        fetch(`${API_BASE}/jobs/${id}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        }),
        fetch(`${API_BASE}/jobs/${id}/events`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        }),
        fetch(`${API_BASE}/documents?job_id=${id}&include_archived=true`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        }),
        fetch(`${API_BASE}/documents`, {
          headers: { Authorization: `Bearer ${token}` },
          signal,
        }),
      ]);

      if (jobRes.status === 404) {
        setError("Job not found in database.");
        setIsLoading(false);
        return;
      }

      const jobData = await jobRes.json();
      if (jobRes.ok) {
        setForm(normalizeJob(jobData));
      } else {
        setError(`Server error: ${jobRes.status}`);
      }

      if (eventRes.ok) {
        setEvents(await eventRes.json());
      }

      if (linkedDocsRes.ok) {
        const linkedDocs = await linkedDocsRes.json();
        setLinkedDocuments(Array.isArray(linkedDocs) ? linkedDocs : []);
      }

      if (libraryDocsRes.ok) {
        const docs = await libraryDocsRes.json();
        const normalizedDocs = Array.isArray(docs) ? docs : [];
        setLibraryDocuments(normalizedDocs);
        const firstUnlinked = normalizedDocs.find((document) =>
          isDocumentAvailableForJob(document, id)
        );
        setSelectedDocumentId((current) => {
          const currentIsAvailable = normalizedDocs.some(
            (document) =>
              String(document.id) === String(current) &&
              isDocumentAvailableForJob(document, id)
          );
          return currentIsAvailable ? current : String(firstUnlinked?.id || "");
        });
      }
    } catch (err) {
      if (err.name === "AbortError") {
        return;
      }
      setError("Failed to connect to backend. Is the server running?");
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, [id, token]);

  useEffect(() => {
    const controller = new AbortController();
    fetchJobData(controller.signal);
    return () => controller.abort();
  }, [fetchJobData]);

  useEffect(() => {
    setSelectedVersions((current) => {
      const next = { ...current };
      linkedDocuments.forEach((document) => {
        if (!next[document.id]) {
          next[document.id] = document.current_version_id || "";
        }
      });
      return next;
    });
  }, [linkedDocuments]);

  const availableDocuments = useMemo(
    () => libraryDocuments.filter((document) => isDocumentAvailableForJob(document, id)),
    [libraryDocuments, id]
  );

  const documentTypeOptions = useMemo(() => {
    const types = new Set();
    availableDocuments.forEach((document) => {
      if (document.document_type) {
        types.add(document.document_type);
      }
    });
    return [...types].sort((a, b) => formatDocumentType(a).localeCompare(formatDocumentType(b)));
  }, [availableDocuments]);

  const filteredAvailableDocuments = useMemo(() => {
    const needle = documentSearch.trim().toLowerCase();

    return availableDocuments.filter((document) => {
      const matchesType =
        documentTypeFilter === "all" || document.document_type === documentTypeFilter;
      const searchable = [
        document.title,
        document.document_type,
        document.status,
        document.company,
        document.job_title,
        ...(document.tags || []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchesType && (!needle || searchable.includes(needle));
    });
  }, [availableDocuments, documentSearch, documentTypeFilter]);

  const selectedDocument = useMemo(
    () => availableDocuments.find((document) => String(document.id) === String(selectedDocumentId)),
    [availableDocuments, selectedDocumentId]
  );
  const researchContextLength = (form.company_research_prompt || "").length;
  const researchContextSummary = [
    { label: "Role", value: form.title },
    { label: "Company", value: form.company },
    { label: "Location", value: form.location },
    { label: "Details", value: form.job_details ? "Included" : "" },
    { label: "Requirements", value: form.job_requirements ? "Included" : "" },
  ].filter((item) => item.value);
  const canGenerateResearch =
    Boolean((form.title || "").trim()) &&
    Boolean((form.company || "").trim()) &&
    !isGeneratingResearch;
  const canGeneratePrep =
    Boolean((form.title || "").trim()) &&
    Boolean((form.company || "").trim()) &&
    !isGeneratingPrep;
  const linkedDocumentVisibility = useMemo(
    () =>
      linkedDocuments.reduce(
        (counts, document) => {
          const visibility = getLibraryVisibility(document);
          if (visibility === "archived") {
            counts.archived += 1;
          } else {
            counts.active += 1;
          }
          return counts;
        },
        { active: 0, archived: 0 }
      ),
    [linkedDocuments]
  );
  const hasDocumentFilters = documentSearch.trim() || documentTypeFilter !== "all";

  useEffect(() => {
    setSelectedDocumentId((current) => {
      if (!current) {
        return filteredAvailableDocuments[0] ? String(filteredAvailableDocuments[0].id) : "";
      }

      const stillVisible = filteredAvailableDocuments.some(
        (document) => String(document.id) === String(current)
      );
      return stillVisible ? current : String(filteredAvailableDocuments[0]?.id || "");
    });
  }, [filteredAvailableDocuments]);

  const handleChange = (event) => {
    setSaved(false);
    if (event.target.name === "company_research_prompt") {
      setResearchStatus("");
    }
    if (["interview_prep_notes", "interview_story_bank", "interview_questions_to_ask"].includes(event.target.name)) {
      setPrepStatus("");
    }
    setForm((prev) => ({
      ...prev,
      [event.target.name]: event.target.value,
    }));
  };

  const saveJob = async (payload) => {
    const response = await fetch(`${API_BASE}/jobs/${id}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.detail || "Failed to save changes");
    }

    setSaved(true);
    fetchJobData();
    setTimeout(() => setSaved(false), 3000);
  };

  const handleStageChange = async (event) => {
    const nextForm = { ...form, stage: event.target.value };
    setForm(nextForm);

    try {
      await saveJob(nextForm);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSubmit = async (event) => {
    if (event?.preventDefault) {
      event.preventDefault();
    }

    try {
      await saveJob(form);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDelete = async () => {
    const confirmed = window.confirm(`Delete ${form.title} at ${form.company}? This cannot be undone.`);
    if (!confirmed) {
      return;
    }

    setIsDeleting(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE}/jobs/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.detail || "Failed to delete job");
      }

      navigate("/");
    } catch (err) {
      setIsDeleting(false);
      setError(err.message);
    }
  };

  const handleResearchSuggestion = (suggestion) => {
    setSaved(false);
    setResearchStatus("");
    setForm((prev) => {
      const current = (prev.company_research_prompt || "").trim();
      if (current.includes(suggestion.prompt)) {
        return prev;
      }

      const nextPrompt = current ? `${current}\n${suggestion.prompt}` : suggestion.prompt;
      return {
        ...prev,
        company_research_prompt: nextPrompt.slice(0, RESEARCH_CONTEXT_LIMIT),
      };
    });
  };

  const handleGenerateResearch = async () => {
    setIsGeneratingResearch(true);
    setError("");
    setResearchStatus("");

    try {
      const response = await fetch(`${API_BASE}/jobs/${id}/company-research`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ prompt_context: form.company_research_prompt || "" }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not generate company research.");
      }

      setForm((prev) => ({
        ...prev,
        company_research_prompt:
          data.job?.company_research_prompt ?? prev.company_research_prompt,
        company_research_notes: data.notes || prev.company_research_notes,
      }));
      setResearchStatus(data.message || "Company research notes generated and saved.");
      setSaved(true);
      fetchJobData();
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsGeneratingResearch(false);
    }
  };

  const handleSaveResearchNotes = async () => {
    setSaved(false);
    setError("");
    setResearchStatus("");
    setIsSavingResearch(true);

    try {
      const response = await fetch(`${API_BASE}/jobs/${id}/company-research`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt_context: form.company_research_prompt || "",
          notes: form.company_research_notes || "",
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not save company research notes.");
      }

      setForm((prev) => ({
        ...prev,
        company_research_prompt:
          data.job?.company_research_prompt ?? prev.company_research_prompt,
        company_research_notes: data.notes ?? prev.company_research_notes,
      }));
      setResearchStatus(data.message || "Company research notes saved successfully.");
      setSaved(true);
      await fetchJobData();
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSavingResearch(false);
    }
  };

  const handleGenerateInterviewPrep = async () => {
    setIsGeneratingPrep(true);
    setError("");
    setPrepStatus("");

    try {
      const response = await fetch(`${API_BASE}/jobs/${id}/interview-prep`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          prompt_context: form.interview_prep_notes || "",
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not generate interview preparation notes.");
      }

      setForm((prev) => ({
        ...prev,
        interview_prep_notes: data.interview_prep_notes ?? prev.interview_prep_notes,
        interview_story_bank: data.interview_story_bank ?? prev.interview_story_bank,
        interview_questions_to_ask:
          data.interview_questions_to_ask ?? prev.interview_questions_to_ask,
      }));
      setPrepStatus(data.message || "Interview preparation notes generated and saved.");
      setSaved(true);
      fetchJobData();
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsGeneratingPrep(false);
    }
  };

  const handleDocumentVersionChange = (documentId, versionId) => {
    setSelectedVersions((current) => ({ ...current, [documentId]: versionId }));
  };

  const clearDocumentFilters = () => {
    setDocumentSearch("");
    setDocumentTypeFilter("all");
  };

  const handleDownloadDocument = async (documentId, versionId) => {
    setError("");
    try {
      const params = versionId ? `?version_id=${encodeURIComponent(versionId)}` : "";
      const response = await fetch(`${API_BASE}/documents/${documentId}/download${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not download this document version.");
      }

      triggerDownload(data.download_url, data.file_name);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleLinkDocument = async () => {
    if (!selectedDocumentId) {
      return;
    }

    setIsLinkingDocument(true);
    setError("");
    setDocumentStatus("");

    try {
      const response = await fetch(`${API_BASE}/documents/${selectedDocumentId}/link`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ job_id: Number(id) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not link the selected document.");
      }

      const nextAvailable = availableDocuments.find((document) => document.id !== Number(selectedDocumentId));
      setSelectedDocumentId(nextAvailable ? String(nextAvailable.id) : "");
      fetchJobData();
      setSaved(true);
      setDocumentStatus(data.message || "Document linked to this job.");
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLinkingDocument(false);
    }
  };

  const handleUnlinkDocument = async (documentId) => {
    setError("");
    setDocumentStatus("");
    try {
      const response = await fetch(`${API_BASE}/documents/${documentId}/unlink`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ job_id: Number(id) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Could not unlink this document.");
      }

      fetchJobData();
      setSaved(true);
      setDocumentStatus(data.message || "Document unlinked from this job.");
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setError(err.message);
    }
  };

  if (isLoading) {
    return (
      <div className="page">
        <p style={{ textAlign: "center" }}>Loading...</p>
      </div>
    );
  }

  return (
    <div className="page" style={{ maxWidth: "1180px", margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: "20px",
          gap: "16px",
          flexWrap: "wrap",
        }}
      >
        <button type="button" className="btn-secondary" onClick={() => navigate("/")}>
          &larr; Back
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: "15px", flexWrap: "wrap" }}>
          {saved ? (
            <span role="status" style={{ color: "var(--success)", fontSize: "0.9rem", fontWeight: "bold" }}>
              Changes Saved!
            </span>
          ) : null}

          {error ? (
            <span role="alert" style={{ color: "var(--danger)", fontSize: "0.9rem" }}>
              {error}
            </span>
          ) : null}

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <label style={{ fontWeight: "bold", color: "var(--text-muted)" }}>Stage:</label>
            <select
              value={form.stage || "Saved"}
              onChange={handleStageChange}
              className="select-pill"
              aria-label="Job stage"
            >
              <option value="Saved">Saved</option>
              <option value="Applied">Applied</option>
              <option value="Interviewing">Interviewing</option>
              <option value="Offer">Offer</option>
              <option value="Rejected">Rejected</option>
            </select>
            <button type="button" className="btn-secondary" onClick={handleDelete} disabled={isDeleting}>
              {isDeleting ? "Deleting..." : "Delete Job"}
            </button>
          </div>
        </div>
      </div>

      <h1>
        {form.title} at {form.company}
      </h1>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.2fr) minmax(320px, 0.8fr)",
          gap: "24px",
          marginTop: "24px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Overview</h2>
            <div className="form-group">
              <label>Job Title</label>
              <input name="title" value={form.title || ""} onChange={handleChange} />

              <label>Company</label>
              <input name="company" value={form.company || ""} onChange={handleChange} />

              <label>Location</label>
              <input name="location" value={form.location || ""} onChange={handleChange} />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label>Activity Date</label>
                  <input name="activity_date" type="date" value={form.activity_date || ""} onChange={handleChange} />
                </div>
                <div>
                  <label>Deadline</label>
                  <input name="deadline" type="date" value={form.deadline || ""} onChange={handleChange} />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label>Response Status</label>
                  <select name="response_status" value={form.response_status || "Not tracked"} onChange={handleChange}>
                    <option value="Not tracked">Not tracked</option>
                    <option value="Awaiting Response">Awaiting Response</option>
                    <option value="Responded">Responded</option>
                    <option value="No Response">No Response</option>
                  </select>
                </div>
                <div>
                  <label>Response Date</label>
                  <input name="response_date" type="date" value={form.response_date || ""} onChange={handleChange} />
                </div>
              </div>

              <button type="button" className="btn-primary" style={{ width: "100%", marginTop: "15px" }} onClick={handleSubmit}>
                Save Overview
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Job Overview</h2>
            <div className="form-group">
              <label>Details</label>
              <textarea
                name="job_details"
                rows="5"
                placeholder="Paste the job summary, responsibilities, or important posting details..."
                value={form.job_details || ""}
                onChange={handleChange}
              />

              <label>Requirements</label>
              <textarea
                name="job_requirements"
                rows="5"
                placeholder="List required skills, qualifications, tools, or experience..."
                value={form.job_requirements || ""}
                onChange={handleChange}
              />

              <button type="button" className="btn-primary" style={{ width: "100%", marginTop: "15px" }} onClick={handleSubmit}>
                Save Job Overview
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Company Research</h2>
            <div className="form-group">
              <label>Research Focus</label>
              <textarea
                name="company_research_prompt"
                rows="4"
                maxLength={RESEARCH_CONTEXT_LIMIT}
                placeholder="Add context like the team you care about, what you want to understand, or questions you want the notes to answer."
                value={form.company_research_prompt || ""}
                onChange={handleChange}
              />
              <div className="research-prompt-actions" aria-label="Research focus suggestions">
                {RESEARCH_PROMPT_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion.label}
                    type="button"
                    className="btn-secondary research-prompt-chip"
                    onClick={() => handleResearchSuggestion(suggestion)}
                    disabled={isGeneratingResearch}
                    title={suggestion.prompt}
                  >
                    {suggestion.label}
                  </button>
                ))}
              </div>
              <div className="research-context-preview" aria-label="Research context preview">
                <span>AI will use</span>
                <div>
                  {researchContextSummary.length ? (
                    researchContextSummary.map((item) => (
                      <span key={item.label}>
                        {item.label}: {item.value}
                      </span>
                    ))
                  ) : (
                    <span>Add a job title and company first</span>
                  )}
                </div>
              </div>
              <div className="research-meta-row">
                <span>
                  {researchContextLength}/{RESEARCH_CONTEXT_LIMIT}
                </span>
                <span>
                  {[form.title, form.company].filter(Boolean).join(" at ") || "Job context"}
                </span>
              </div>

              <button type="button" className="btn-secondary" onClick={handleGenerateResearch} disabled={!canGenerateResearch}>
                {isGeneratingResearch ? "Generating..." : "Generate Research Notes"}
              </button>
              {researchStatus ? (
                <p role="status" className="research-status">
                  {researchStatus}
                </p>
              ) : null}

              <label>Research Notes</label>
              <textarea
                name="company_research_notes"
                rows="10"
                placeholder="Generated research notes and manual notes will live here."
                value={form.company_research_notes || ""}
                onChange={handleChange}
              />

              <button
                type="button"
                className="btn-primary"
                style={{ width: "100%", marginTop: "15px" }}
                onClick={handleSaveResearchNotes}
                disabled={isSavingResearch}
              >
                {isSavingResearch ? "Saving Research Notes..." : "Save Research Notes"}
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Interview Tracking</h2>
            <div className="form-group">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label>Interview Round</label>
                  <input
                    name="interview_round"
                    placeholder="Phone Screen, Final Round..."
                    value={form.interview_round || ""}
                    onChange={handleChange}
                  />
                </div>
                <div>
                  <label>Interview Type</label>
                  <select name="interview_type" value={form.interview_type || ""} onChange={handleChange}>
                    <option value="">Select type</option>
                    <option value="Recruiter Screen">Recruiter Screen</option>
                    <option value="Phone Screen">Phone Screen</option>
                    <option value="Technical">Technical</option>
                    <option value="Behavioral">Behavioral</option>
                    <option value="Onsite">Onsite</option>
                    <option value="Final Round">Final Round</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label>Interview Date</label>
                  <input name="interview_date" type="date" value={form.interview_date || ""} onChange={handleChange} />
                </div>
                <div>
                  <label>Interviewer Name</label>
                  <input
                    name="interviewer_name"
                    placeholder="Who are you meeting with?"
                    value={form.interviewer_name || ""}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <label>Interview Location / Link</label>
              <input
                name="interview_location"
                placeholder="Zoom link, office, phone..."
                value={form.interview_location || ""}
                onChange={handleChange}
              />

              <label>Interview Notes</label>
              <textarea
                name="interview_notes"
                rows="4"
                placeholder="Prep notes, feedback, questions asked..."
                value={form.interview_notes || ""}
                onChange={handleChange}
              />

              <button type="button" className="btn-primary" style={{ width: "100%", marginTop: "15px" }} onClick={handleSubmit}>
                Save Interview Tracking
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Interview Preparation Notes</h2>
            <div className="form-group">
              <button
                type="button"
                className="btn-secondary"
                onClick={handleGenerateInterviewPrep}
                disabled={!canGeneratePrep}
              >
                {isGeneratingPrep ? "Generating..." : "Generate Interview Prep Notes"}
              </button>
              {prepStatus ? (
                <p role="status" className="research-status">
                  {prepStatus}
                </p>
              ) : null}

              <label>Preparation Notes</label>
              <textarea
                name="interview_prep_notes"
                rows="6"
                placeholder="Capture preparation strategy, role-specific focus points, and reminders before the interview."
                value={form.interview_prep_notes || ""}
                onChange={handleChange}
              />

              <label>Story Bank</label>
              <textarea
                name="interview_story_bank"
                rows="4"
                placeholder="Add STAR stories, wins, recovery moments, and examples of ownership."
                value={form.interview_story_bank || ""}
                onChange={handleChange}
              />

              <label>Questions To Ask</label>
              <textarea
                name="interview_questions_to_ask"
                rows="4"
                placeholder="Capture smart questions for recruiters, managers, or interview loops."
                value={form.interview_questions_to_ask || ""}
                onChange={handleChange}
              />

              <button type="button" className="btn-primary" style={{ width: "100%", marginTop: "15px" }} onClick={handleSubmit}>
                Save Interview Preparation Notes
              </button>
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Follow-Up & Reminder Tracking</h2>
            <div className="form-group">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label>Follow-Up Status</label>
                  <select name="follow_up_status" value={form.follow_up_status || "Not tracked"} onChange={handleChange}>
                    <option value="Not tracked">Not tracked</option>
                    <option value="Planned">Planned</option>
                    <option value="Sent">Sent</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label>Follow-Up Date</label>
                  <input name="follow_up_date" type="date" value={form.follow_up_date || ""} onChange={handleChange} />
                </div>
              </div>

              <label>Follow-Up Notes</label>
              <textarea
                name="follow_up_notes"
                rows="3"
                placeholder="Who to follow up with, what to ask, next steps..."
                value={form.follow_up_notes || ""}
                onChange={handleChange}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                <div>
                  <label>Reminder Status</label>
                  <select name="reminder_status" value={form.reminder_status || "Not tracked"} onChange={handleChange}>
                    <option value="Not tracked">Not tracked</option>
                    <option value="Scheduled">Scheduled</option>
                    <option value="Snoozed">Snoozed</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label>Reminder Date</label>
                  <input name="reminder_date" type="date" value={form.reminder_date || ""} onChange={handleChange} />
                </div>
              </div>

              <button type="button" className="btn-primary" style={{ width: "100%", marginTop: "15px" }} onClick={handleSubmit}>
                Save Follow-Up & Reminder Tracking
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div className="card">
            <div className="job-library-header">
              <div>
                <h2 style={{ fontSize: "1.1rem", marginBottom: "4px" }}>Linked Library Documents</h2>
                <p className="job-library-subtitle">
                  {linkedDocuments.length} linked ({linkedDocumentVisibility.active} active,{" "}
                  {linkedDocumentVisibility.archived} archived), {availableDocuments.length} available
                </p>
              </div>
              {hasDocumentFilters ? (
                <button type="button" className="btn-secondary job-library-clear" onClick={clearDocumentFilters}>
                  Clear
                </button>
              ) : null}
            </div>

            <div className="job-library-panel">
              {documentStatus ? (
                <p role="status" className="job-library-status">
                  {documentStatus}
                </p>
              ) : null}

              <div className="job-library-controls">
                <input
                  type="search"
                  placeholder="Search library documents"
                  value={documentSearch}
                  onChange={(event) => setDocumentSearch(event.target.value)}
                  aria-label="Search library documents"
                />
                <select
                  value={documentTypeFilter}
                  onChange={(event) => setDocumentTypeFilter(event.target.value)}
                  aria-label="Filter library documents by type"
                >
                  <option value="all">All types</option>
                  {documentTypeOptions.map((type) => (
                    <option key={type} value={type}>
                      {formatDocumentType(type)}
                    </option>
                  ))}
                </select>
              </div>

              <label className="field-stack">
                Link An Existing Document
                <select value={selectedDocumentId} onChange={(event) => setSelectedDocumentId(event.target.value)}>
                  <option value="">
                    {filteredAvailableDocuments.length === 0
                      ? "No matching unlinked documents"
                      : "Choose a document from your library"}
                  </option>
                  {filteredAvailableDocuments.map((document) => (
                    <option key={document.id} value={document.id}>
                      {document.title} - {formatDocumentType(document.document_type)} - {document.status}
                    </option>
                  ))}
                </select>
              </label>

              {selectedDocument ? (
                <div className="job-library-preview">
                  <strong>{selectedDocument.title}</strong>
                  <div className="job-library-chip-row">
                    <span>{formatDocumentType(selectedDocument.document_type)}</span>
                    <span>{selectedDocument.status}</span>
                    <span className="job-library-visibility-badge">
                      {formatLibraryVisibility(selectedDocument)}
                    </span>
                    <span>
                      {selectedDocument.version_count || 0} version{selectedDocument.version_count === 1 ? "" : "s"}
                    </span>
                  </div>
                  {selectedDocument.job_title || selectedDocument.company ? (
                    <span className="job-library-context">
                      Last used for {[selectedDocument.job_title, selectedDocument.company].filter(Boolean).join(" at ")}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <button
                type="button"
                className="btn-secondary job-library-primary-action"
                onClick={handleLinkDocument}
                disabled={!selectedDocumentId || isLinkingDocument}
              >
                {isLinkingDocument ? "Linking..." : "Link Selected Document"}
              </button>

              {availableDocuments.length === 0 ? (
                <p className="job-library-empty">
                  Every active library document is already linked to this job.
                </p>
              ) : filteredAvailableDocuments.length === 0 ? (
                <p className="job-library-empty">
                  No unlinked documents match your filters.
                </p>
              ) : null}

              <div className="job-library-linked-heading">
                <span>Linked to this job</span>
                <span>{linkedDocuments.length}</span>
              </div>

              {linkedDocuments.length === 0 ? (
                <p className="job-library-empty">
                  No documents linked to this job yet.
                </p>
              ) : (
                linkedDocuments.map((document) => {
                  const visibility = getLibraryVisibility(document);
                  const versions = [...(document.versions || [])].sort(
                    (a, b) => (b.version_number || 0) - (a.version_number || 0)
                  );
                  const selectedVersion =
                    versions.find((version) => version.id === selectedVersions[document.id]) ||
                    document.current_version ||
                    versions[0];

                  return (
                    <div
                      key={document.id}
                      className={`job-library-linked-card ${
                        visibility === "archived" ? "is-archived" : ""
                      }`}
                    >
                      <div className="job-library-linked-topline">
                        <div>
                          <div className="job-library-linked-title">{document.title}</div>
                          <div className="job-library-linked-meta">
                            {formatDocumentType(document.document_type)} - {document.status} -{" "}
                            {formatLibraryVisibility(document)} - {document.version_count} version
                            {document.version_count === 1 ? "" : "s"}
                          </div>
                        </div>
                        <button type="button" className="btn-secondary" onClick={() => handleUnlinkDocument(document.id)}>
                          Unlink
                        </button>
                      </div>

                      <label className="field-stack">
                        Version
                        <select
                          value={selectedVersion?.id || ""}
                          onChange={(event) => handleDocumentVersionChange(document.id, event.target.value)}
                        >
                          {versions.map((version) => (
                            <option key={version.id} value={version.id}>
                              {`v${version.version_number} • ${formatDateTime(version.created_at)}`}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="job-library-version-note">
                        {selectedVersion?.notes || "No note saved for this version."}
                      </div>

                      <button
                        type="button"
                        className="job-library-download"
                        onClick={() => handleDownloadDocument(document.id, selectedVersion?.id)}
                      >
                        Download Selected Version
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Activity Timeline</h2>
            <div style={{ maxHeight: "420px", overflowY: "auto", paddingRight: "10px" }}>
              {events.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.9em" }}>No history recorded yet.</p>
              ) : (
                events.map((event) => {
                  const label = getEventLabel(event);
                  return (
                    <div
                      key={event.id}
                      style={{
                        padding: "10px 0",
                        borderLeft: "2px solid var(--accent)",
                        paddingLeft: "15px",
                        position: "relative",
                        marginBottom: "10px",
                      }}
                    >
                      <div
                        style={{
                          width: "10px",
                          height: "10px",
                          borderRadius: "50%",
                          background: "var(--accent)",
                          position: "absolute",
                          left: "-6px",
                          top: "15px",
                        }}
                      />

                      <div style={{ fontSize: "0.85em", fontWeight: "bold" }}>{label.title}</div>
                      <div style={{ fontSize: "0.75em", color: "var(--text-muted)" }}>{label.subtitle}</div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: "16px" }}>Contact Notes</h2>
            <textarea name="contact_notes" value={form.contact_notes || ""} onChange={handleChange} rows="6" style={{ width: "100%" }} />
            <button type="button" className="btn-primary" style={{ width: "100%", marginTop: "15px" }} onClick={handleSubmit}>
              Save Contact Notes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
