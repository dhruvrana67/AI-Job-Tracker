// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Dashboard from "./pages/Dashboard";
import JobDetail from "./pages/JobDetail";

vi.mock("./context/AuthContext", () => ({
  useAuth: () => ({
    token: "test-token",
    email: "tester@example.com",
  }),
}));

function createJsonResponse(data, ok = true, status = 200) {
  return {
    ok,
    status,
    json: vi.fn().mockResolvedValue(data),
  };
}

describe("job workflow", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows dashboard metrics and filters jobs by selected stage", async () => {
    const jobs = [
      {
        id: 1,
        title: "Frontend Engineer",
        company: "Acme",
        location: "Remote",
        stage: "Saved",
        activity_date: "2026-04-01",
        response_status: "",
      },
      {
        id: 2,
        title: "Platform Engineer",
        company: "Beta",
        location: "Boston, MA",
        stage: "Applied",
        activity_date: "2026-04-02",
        response_status: "Awaiting Response",
      },
      {
        id: 3,
        title: "Product Engineer",
        company: "Gamma",
        location: "New York, NY",
        stage: "Interviewing",
        activity_date: "2026-04-03",
        response_status: "Responded",
      },
      {
        id: 4,
        title: "Staff Engineer",
        company: "Delta",
        location: "Remote",
        stage: "Offer",
        activity_date: "2026-04-04",
        response_status: "Responded",
      },
      {
        id: 5,
        title: "Systems Engineer",
        company: "Echo",
        location: "Chicago, IL",
        stage: "Rejected",
        activity_date: "2026-04-05",
        response_status: "Responded",
      },
    ];

    const fetchMock = vi.fn((url) => {
      if (url === "http://127.0.0.1:8000/profile") {
        return Promise.resolve(createJsonResponse({ name: "Taylor" }));
      }

      if (url === "http://127.0.0.1:8000/dashboard/metrics") {
        return Promise.resolve(
          createJsonResponse({
            stage_counts: {
              total: 5,
              saved: 1,
              applied: 1,
              interviewing: 1,
              offers: 1,
              rejected: 1,
            },
            response_tracking: {
              active_pipeline: 4,
              responded: 3,
              awaiting_response: 1,
              response_rate: 75,
            },
            velocity: {
              saved_to_applied_avg_days: 2,
              applied_to_interview_avg_days: 5,
              interview_to_offer_avg_days: 7,
              response_avg_days: 4,
              time_in_stage: {
                Saved: 2,
                Applied: 4,
                Interviewing: 6,
                Offer: 3,
                Rejected: 5,
              },
            },
            stage_conversion: {
              saved_to_applied: { completed: 4, total: 5, rate: 80 },
              applied_to_interview: { completed: 3, total: 4, rate: 75 },
              interview_to_offer: { completed: 1, total: 2, rate: 50 },
            },
          })
        );
      }

      if (url === "http://127.0.0.1:8000/jobs") {
        return Promise.resolve(createJsonResponse(jobs));
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );

    expect(await screen.findByText("Welcome Back")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Taylor's Job Dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Platform Engineer")).toBeInTheDocument();
    expect(screen.getByText("Product Engineer")).toBeInTheDocument();
    expect(screen.getByText("Staff Engineer")).toBeInTheDocument();
    expect(screen.getByText("Systems Engineer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Response Rate 75% 3\/4 responded/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Interviewing 1/i }));

    expect(await screen.findByText(/Filtering jobs by/i)).toHaveTextContent("Interviewing");
    expect(screen.getByText("Product Engineer")).toBeInTheDocument();
    expect(screen.queryByText("Frontend Engineer")).not.toBeInTheDocument();
    expect(screen.queryByText("Platform Engineer")).not.toBeInTheDocument();
    expect(screen.queryByText("Staff Engineer")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Response Rate/i }));

    expect(await screen.findByText(/Filtering jobs by/i)).toHaveTextContent("response rate");
    expect(screen.getByText("Product Engineer")).toBeInTheDocument();
    expect(screen.getByText("Staff Engineer")).toBeInTheDocument();
    expect(screen.getByText("Systems Engineer")).toBeInTheDocument();
    expect(screen.queryByText("Frontend Engineer")).not.toBeInTheDocument();
    expect(screen.queryByText("Platform Engineer")).not.toBeInTheDocument();
  });

  it("loads job details and persists stage changes", async () => {
    const job = {
      id: 42,
      title: "Backend Engineer",
      company: "Oceanic",
      location: "Remote",
      stage: "Saved",
      activity_date: "2026-04-10",
      deadline: "2026-04-20",
      job_details: "Build backend APIs for ocean logistics.",
      job_requirements: "Python, FastAPI, and SQL experience.",
      contact_notes: "Initial recruiter outreach",
    };
    const events = [
      { id: 1, old_stage: null, new_stage: "Saved", created_at: "2026-04-01T13:30:00Z" },
      { id: 2, old_stage: "Saved", new_stage: "Applied", created_at: "2026-04-05T15:00:00Z" },
    ];

    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "http://127.0.0.1:8000/jobs/42" && !options.method) {
        return Promise.resolve(createJsonResponse(job));
      }

      if (url === "http://127.0.0.1:8000/jobs/42/events") {
        return Promise.resolve(createJsonResponse(events));
      }

      if (url === "http://127.0.0.1:8000/documents?job_id=42&include_archived=true") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/documents") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/jobs/42" && options.method === "PUT") {
        return Promise.resolve(createJsonResponse({ ...job, ...JSON.parse(options.body) }));
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/job/42"]}>
        <Routes>
          <Route path="/job/:id" element={<JobDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: /Backend Engineer at Oceanic/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue("Saved")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Build backend APIs for ocean logistics.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Python, FastAPI, and SQL experience.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Initial recruiter outreach")).toBeInTheDocument();
    expect(screen.getByText("Moved to Applied")).toBeInTheDocument();

    fireEvent.change(screen.getByDisplayValue("Saved"), { target: { value: "Interviewing" } });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/jobs/42",
        expect.objectContaining({
          method: "PUT",
          body: expect.stringContaining('"stage":"Interviewing"'),
        })
      );
    });

    expect(await screen.findByText("Changes Saved!")).toBeInTheDocument();

    const putCalls = fetchMock.mock.calls.filter(
      ([url, options]) => url === "http://127.0.0.1:8000/jobs/42" && options?.method === "PUT"
    );
    expect(putCalls).toHaveLength(1);
  });

  it("generates company research from user-provided job detail context", async () => {
    let job = {
      id: 42,
      title: "Backend Engineer",
      company: "Oceanic",
      location: "Remote",
      stage: "Saved",
      activity_date: "2026-04-10",
      company_research_prompt: "",
      company_research_notes: "",
    };
    const generatedNotes = "Snapshot\n- Oceanic is hiring for backend platform work.\n\nInterview Talking Points\n- Connect API ownership to the role.";

    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "http://127.0.0.1:8000/jobs/42" && !options.method) {
        return Promise.resolve(createJsonResponse(job));
      }

      if (url === "http://127.0.0.1:8000/jobs/42/events") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/documents?job_id=42&include_archived=true") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/documents") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/jobs/42/company-research" && options.method === "POST") {
        job = {
          ...job,
          company_research_prompt: JSON.parse(options.body).prompt_context,
          company_research_notes: generatedNotes,
        };
        return Promise.resolve(
          createJsonResponse({
            message: "Company research notes generated successfully.",
            notes: generatedNotes,
            job,
          })
        );
      }

      if (url === "http://127.0.0.1:8000/jobs/42/company-research" && options.method === "PUT") {
        const payload = JSON.parse(options.body);
        job = {
          ...job,
          company_research_prompt: payload.prompt_context,
          company_research_notes: payload.notes,
        };
        return Promise.resolve(
          createJsonResponse({
            message: "Company research notes saved successfully.",
            notes: payload.notes,
            job,
          })
        );
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/job/42"]}>
        <Routes>
          <Route path="/job/:id" element={<JobDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: /Backend Engineer at Oceanic/i })).toBeInTheDocument();

    expect(screen.getByLabelText("Research context preview")).toHaveTextContent("Role: Backend Engineer");
    expect(screen.getByLabelText("Research context preview")).toHaveTextContent("Company: Oceanic");

    fireEvent.click(screen.getByRole("button", { name: /Questions to ask/i }));
    fireEvent.click(screen.getByRole("button", { name: /Generate Research Notes/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/jobs/42/company-research",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            prompt_context: "Suggest thoughtful questions to ask the hiring manager.",
          }),
        })
      );
    });

    expect(await screen.findByText("Company research notes generated successfully.")).toBeInTheDocument();
    const generatedNotesField = screen.getByDisplayValue(/Oceanic is hiring for backend platform work/i);
    expect(generatedNotesField).toBeInTheDocument();

    const editedNotes = `${generatedNotes}\n\nManual follow-up: ask about team ownership.`;
    fireEvent.change(generatedNotesField, {
      target: { name: "company_research_notes", value: editedNotes },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Research Notes/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/jobs/42/company-research",
        expect.objectContaining({
          method: "PUT",
          body: expect.stringContaining("Manual follow-up: ask about team ownership."),
        })
      );
    });
    expect(await screen.findByText("Company research notes saved successfully.")).toBeInTheDocument();
  });

  it("filters library documents and links a selected document to the job", async () => {
    const job = {
      id: 42,
      title: "Backend Engineer",
      company: "Oceanic",
      location: "Remote",
      stage: "Saved",
      activity_date: "2026-04-10",
    };
    const linkedDocuments = [
      {
        id: 9,
        title: "Cover Letter - Oceanic",
        document_type: "cover_letter",
        status: "Draft",
        library_visibility: "active",
        is_archived: false,
        linked_job_ids: [42],
        versions: [],
        version_count: 0,
      },
      {
        id: 12,
        title: "Archived Interview Notes",
        document_type: "notes",
        status: "Submitted",
        library_visibility: "archived",
        is_archived: true,
        linked_job_ids: [42],
        versions: [],
        version_count: 0,
      },
    ];
    const libraryDocuments = [
      linkedDocuments[0],
      {
        id: 10,
        title: "Backend Resume",
        document_type: "resume",
        status: "Ready",
        library_visibility: "active",
        is_archived: false,
        linked_job_ids: [],
        versions: [
          {
            id: "version-1",
            version_number: 1,
            created_at: "2026-04-10T12:00:00Z",
            notes: "Tailored resume",
          },
        ],
        current_version_id: "version-1",
        version_count: 1,
      },
      {
        id: 11,
        title: "Reference Sheet",
        document_type: "portfolio",
        status: "Ready",
        library_visibility: "active",
        is_archived: false,
        linked_job_ids: [],
        versions: [],
        version_count: 0,
      },
      {
        id: 13,
        title: "Archived General Notes",
        document_type: "notes",
        status: "Draft",
        library_visibility: "archived",
        is_visible_in_library: false,
        is_archived: true,
        linked_job_ids: [],
        versions: [],
        version_count: 0,
      },
    ];

    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "http://127.0.0.1:8000/jobs/42") {
        return Promise.resolve(createJsonResponse(job));
      }

      if (url === "http://127.0.0.1:8000/jobs/42/events") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/documents?job_id=42&include_archived=true") {
        return Promise.resolve(createJsonResponse(linkedDocuments));
      }

      if (url === "http://127.0.0.1:8000/documents") {
        return Promise.resolve(createJsonResponse(libraryDocuments));
      }

      if (url === "http://127.0.0.1:8000/documents/10/link" && options.method === "POST") {
        return Promise.resolve(
          createJsonResponse({
            message: "Document linked to job successfully",
            document: { ...libraryDocuments[1], linked_job_ids: [42] },
          })
        );
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/job/42"]}>
        <Routes>
          <Route path="/job/:id" element={<JobDetail />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Cover Letter - Oceanic")).toBeInTheDocument();
    expect(screen.getByText("Archived Interview Notes")).toBeInTheDocument();
    expect(screen.getByText("2 linked (1 active, 1 archived), 2 available")).toBeInTheDocument();
    expect(screen.getByText(/Notes - Submitted - Archived library/i)).toBeInTheDocument();
    expect(screen.getByText("Backend Resume")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Archived General Notes/i })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search library documents"), {
      target: { value: "resume" },
    });

    expect(screen.getByText("Backend Resume")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Reference Sheet/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Link Selected Document/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "http://127.0.0.1:8000/documents/10/link",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ job_id: 42 }),
        })
      );
    });

    expect(await screen.findByText("Document linked to job successfully")).toBeInTheDocument();
  });
});
