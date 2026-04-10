// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import Profile from "./pages/Profile";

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

function renderProfile() {
  render(
    <MemoryRouter>
      <Profile />
    </MemoryRouter>
  );
}

describe("profile completion logic", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("calculates completion percentage from loaded profile data", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((url) => {
        if (url === "http://127.0.0.1:8000/profile") {
          return Promise.resolve(
            createJsonResponse({
              name: "Taylor Dev",
              bio: "Building great products",
              location: "Remote",
              phone: "5551234567",
              linkedin: "https://linkedin.com/in/taylor",
              experiences: [
                {
                  title: "Software Engineer",
                  company: "Acme",
                  start_date: "2024-01-01",
                  end_date: "2025-01-01",
                },
              ],
              educations: [
                {
                  school: "State University",
                  degree: "BS Computer Science",
                  start_date: "2020-08",
                  end_date: "2024-05",
                },
              ],
              skills: ["React", "Testing"],
              career_preferences: {
                desired_roles: ["Frontend Engineer"],
                preferred_locations: ["Remote"],
                employment_types: ["Full-time"],
                work_setting: "Remote",
                salary_expectation: "$120k+",
                notes: "Product-focused teams",
              },
            })
          );
        }

        if (url === "http://127.0.0.1:8000/skills") {
          return Promise.resolve(createJsonResponse(["React", "Testing", "Node.js"]));
        }

        throw new Error(`Unexpected fetch: ${url}`);
      })
    );

    renderProfile();

    expect(await screen.findByText(/Profile completion:/i)).toHaveTextContent("100%");
    expect(screen.getByText(/\(14\/14 items\)/i)).toBeInTheDocument();
    expect(screen.getByText("React")).toBeInTheDocument();
    expect(screen.getByText(/Desired roles:/i)).toBeInTheDocument();
  });

  it("blocks autosave when phone validation fails", async () => {
    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "http://127.0.0.1:8000/profile" && !options.method) {
        return Promise.resolve(createJsonResponse({}));
      }

      if (url === "http://127.0.0.1:8000/skills") {
        return Promise.resolve(createJsonResponse([]));
      }

      if (url === "http://127.0.0.1:8000/profile" && options.method === "POST") {
        return Promise.resolve(createJsonResponse({}));
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    renderProfile();

    expect(await screen.findAllByPlaceholderText("Full Name")).toHaveLength(1);

    fireEvent.change(screen.getByPlaceholderText("Phone"), {
      target: { value: "12345" },
    });

    expect(await screen.findAllByText("Phone number must contain exactly 10 digits.")).toHaveLength(2);

    const postCalls = fetchMock.mock.calls.filter(
      ([url, options]) => url === "http://127.0.0.1:8000/profile" && options?.method === "POST"
    );
    expect(postCalls).toHaveLength(0);
  });

  it("prevents adding duplicate skills regardless of letter casing", async () => {
    const fetchMock = vi.fn((url, options = {}) => {
      if (url === "http://127.0.0.1:8000/profile" && !options.method) {
        return Promise.resolve(
          createJsonResponse({
            skills: ["React"],
            experiences: [],
            educations: [],
            career_preferences: {
              desired_roles: [],
              preferred_locations: [],
              employment_types: [],
              work_setting: "",
              salary_expectation: "",
              notes: "",
            },
          })
        );
      }

      if (url === "http://127.0.0.1:8000/skills" && !options.method) {
        return Promise.resolve(createJsonResponse(["React", "Node.js"]));
      }

      if (url === "http://127.0.0.1:8000/skills" && options.method === "POST") {
        return Promise.resolve(createJsonResponse({ name: "react" }));
      }

      if (url === "http://127.0.0.1:8000/profile" && options.method === "POST") {
        return Promise.resolve(createJsonResponse({}));
      }

      throw new Error(`Unexpected fetch: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    renderProfile();

    await screen.findByText("React");

    fireEvent.click(screen.getAllByRole("button", { name: /^Add Skill$/i })[0]);
    fireEvent.change(screen.getByPlaceholderText("Search or add a skill"), {
      target: { value: "react" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: /^Add Skill$/i })[1]);

    expect(await screen.findAllByText("That skill is already on your profile.")).toHaveLength(2);

    const skillCreateCalls = fetchMock.mock.calls.filter(
      ([url, options]) => url === "http://127.0.0.1:8000/skills" && options?.method === "POST"
    );
    const profileSaveCalls = fetchMock.mock.calls.filter(
      ([url, options]) => url === "http://127.0.0.1:8000/profile" && options?.method === "POST"
    );

    expect(skillCreateCalls).toHaveLength(0);
    expect(profileSaveCalls).toHaveLength(0);
  });
});
