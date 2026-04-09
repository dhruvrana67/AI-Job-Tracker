import { useState, useEffect, useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import JobCard from "./JobCard";

const API_BASE = "http://127.0.0.1:8000";

export default function JobList({
  refresh,
  searchQuery = "",
  filterStage = "",
  filterLocation = "",
  filterDeadline = "",
  sortBy = "activity_desc",
  onJobsLoaded,
}) {
  const [jobs, setJobs] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;
    setIsLoading(true);
    fetch(`${API_BASE}/jobs`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to fetch");
        return res.json();
      })
      .then((data) => {
        const nextJobs = Array.isArray(data) ? data : [];
        setJobs(nextJobs);
        if (onJobsLoaded) onJobsLoaded(nextJobs);
      })
      .catch(() => {
        setJobs([]);
        if (onJobsLoaded) onJobsLoaded([]);
      })
      .finally(() => setIsLoading(false));
  }, [refresh, token, onJobsLoaded]);

  const displayed = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const soon = new Date(today);
    soon.setDate(today.getDate() + 7);

    let result = [...jobs];

    // Immediate text search (client-side)
    if (searchQuery.trim()) {
      const needle = searchQuery.toLowerCase();
      result = result.filter(
        (j) =>
          (j.title || "").toLowerCase().includes(needle) ||
          (j.company || "").toLowerCase().includes(needle) ||
          (j.location || "").toLowerCase().includes(needle) ||
          (j.stage || "").toLowerCase().includes(needle) ||
          (j.contact_notes || "").toLowerCase().includes(needle)
      );
    }

    // Stage filter
    if (filterStage) result = result.filter((j) => j.stage === filterStage);

    // Location filter
    if (filterLocation) result = result.filter((j) => j.location === filterLocation);

    // Deadline state filter
    if (filterDeadline === "has") {
      result = result.filter((j) => j.deadline);
    } else if (filterDeadline === "none") {
      result = result.filter((j) => !j.deadline);
    } else if (filterDeadline === "overdue") {
      result = result.filter((j) => j.deadline && new Date(j.deadline) < today);
    } else if (filterDeadline === "soon") {
      result = result.filter(
        (j) => j.deadline && new Date(j.deadline) >= today && new Date(j.deadline) <= soon
      );
    }

    // Sort
    return result.sort((a, b) => {
      if (sortBy === "activity_desc")
        return new Date(b.activity_date || 0) - new Date(a.activity_date || 0);
      if (sortBy === "activity_asc")
        return new Date(a.activity_date || 0) - new Date(b.activity_date || 0);
      if (sortBy === "deadline") {
        if (!a.deadline && !b.deadline) return 0;
        if (!a.deadline) return 1;
        if (!b.deadline) return -1;
        return new Date(a.deadline) - new Date(b.deadline);
      }
      if (sortBy === "company")
        return (a.company || "").localeCompare(b.company || "");
      if (sortBy === "created")
        return new Date(b.created_at || 0) - new Date(a.created_at || 0);
      return 0;
    });
  }, [jobs, searchQuery, filterStage, filterLocation, filterDeadline, sortBy]);

  if (isLoading) {
    return (
      <p style={{ color: "var(--text-muted)", textAlign: "center" }}>Loading your jobs...</p>
    );
  }

  if (displayed.length === 0) {
    const hasFilters = searchQuery || filterStage || filterLocation || filterDeadline;
    return (
      <p style={{ color: "var(--text-muted)" }}>
        {hasFilters
          ? "No jobs match your current filters."
          : "No jobs yet. Add one above or browse job postings."}
      </p>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      {displayed.map((job) => (
        <JobCard key={job.id} job={job} />
      ))}
    </div>
  );
}
