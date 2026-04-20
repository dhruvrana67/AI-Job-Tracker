import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { API_BASE } from "../lib/api";
import JobCard from "./JobCard";

function textValue(value) {
  return (value || "").toString().toLowerCase();
}

function dateValue(value) {
  const time = value ? new Date(value).getTime() : 0;
  return Number.isNaN(time) ? 0 : time;
}

function sortJobs(items, sortBy) {
  const sorted = [...items];

  switch (sortBy) {
    case "activity_desc":
      return sorted.sort((a, b) => dateValue(b.activity_date) - dateValue(a.activity_date));

    case "activity_asc":
      return sorted.sort((a, b) => dateValue(a.activity_date) - dateValue(b.activity_date));

    case "deadline_asc":
      return sorted.sort((a, b) => {
        const aDate = dateValue(a.deadline);
        const bDate = dateValue(b.deadline);

        if (!aDate && !bDate) return 0;
        if (!aDate) return 1;
        if (!bDate) return -1;

        return aDate - bDate;
      });

    case "title_asc":
      return sorted.sort((a, b) => textValue(a.title).localeCompare(textValue(b.title)));

    case "company_asc":
      return sorted.sort((a, b) => textValue(a.company).localeCompare(textValue(b.company)));

    case "stage_asc":
      return sorted.sort((a, b) => textValue(a.stage).localeCompare(textValue(b.stage)));

    default:
      return sorted;
  }
}

export default function JobList({
  refresh,
  query = "",
  sortBy = "activity_desc",
  onJobsLoaded,
}) {
  const [jobs, setJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;

    const controller = new AbortController();

    const fetchJobs = async () => {
      try {
        const url = new URL(`${API_BASE}/jobs`);

        if (query.trim()) {
          url.searchParams.set("q", query.trim());
        }

        const res = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error("Failed to fetch");
        }

        const data = await res.json();
        const nextJobs = Array.isArray(data) ? data : [];

        setJobs(nextJobs);
        if (onJobsLoaded) {
          onJobsLoaded(nextJobs);
        }
        setIsLoading(false);
      } catch (err) {
        if (err.name === "AbortError") {
          return;
        }
        console.error("Failed to fetch jobs:", err);

        setJobs([]);
        if (onJobsLoaded) {
          onJobsLoaded([]);
        }
        setIsLoading(false);
      }
    };

    setIsLoading(true);
    fetchJobs();

    return () => {
      controller.abort();
    };
  }, [refresh, token, query, onJobsLoaded]);

  const sortedJobs = useMemo(() => sortJobs(jobs, sortBy), [jobs, sortBy]);

  if (isLoading) {
    return (
      <p style={{ color: "var(--text-muted)", textAlign: "center" }}>
        Loading your jobs...
      </p>
    );
  }

  if (sortedJobs.length === 0) {
    return (
      <p style={{ color: "var(--text-muted)" }}>
        {query
          ? `No jobs found for "${query}".`
          : "No jobs yet. Add one above or browse job postings."}
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {sortedJobs.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}
