import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";

const EMPTY_EXPERIENCE = {
  title: "",
  company: "",
  location: "",
  start_date: "",
  end_date: "",
  description: "",
  is_current: false,
};

const EMPTY_EDUCATION = {
  school: "",
  degree: "",
  field_of_study: "",
  location: "",
  start_date: "",
  end_date: "",
  description: "",
};

const EMPTY_CAREER_PREFERENCES = {
  desired_roles: [],
  preferred_locations: [],
  employment_types: [],
  work_setting: "",
  salary_expectation: "",
  notes: "",
};

const EMPTY_PROFILE = {
  name: "",
  bio: "",
  location: "",
  phone: "",
  linkedin: "",
  experiences: [],
  educations: [],
  skills: [],
  career_preferences: EMPTY_CAREER_PREFERENCES,
};

const BASELINE_FIELDS = ["name", "bio", "location", "phone", "linkedin"];
const SECTION_KEYS = {
  BASICS: "basics",
  EXPERIENCE: "experience",
  EDUCATION: "education",
  SKILLS: "skills",
  CAREER_PREFERENCES: "careerPreferences",
};

function formatExperienceDate(dateValue) {
  if (!dateValue) {
    return "";
  }

  const parsedDate = new Date(`${dateValue}T00:00:00`);
  if (Number.isNaN(parsedDate.getTime())) {
    return dateValue;
  }

  return parsedDate.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

function normalizeExperience(experience = {}) {
  return {
    ...EMPTY_EXPERIENCE,
    ...experience,
    is_current: Boolean(experience.is_current),
    end_date: experience.is_current ? "" : (experience.end_date || ""),
  };
}

function normalizeEducation(education = {}) {
  return {
    ...EMPTY_EDUCATION,
    ...education,
    end_date: education.end_date || "",
  };
}

function normalizeCareerPreferences(preferences = {}) {
  return {
    ...EMPTY_CAREER_PREFERENCES,
    ...preferences,
    desired_roles: Array.isArray(preferences.desired_roles) ? preferences.desired_roles : [],
    preferred_locations: Array.isArray(preferences.preferred_locations) ? preferences.preferred_locations : [],
    employment_types: Array.isArray(preferences.employment_types) ? preferences.employment_types : [],
  };
}

function parseListInput(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter(Boolean);
  }

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatListOutput(items) {
  return items.join(", ");
}

function isExperienceComplete(experience) {
  return Boolean(
    experience.title.trim() &&
    experience.company.trim() &&
    experience.start_date &&
    (experience.is_current || experience.end_date)
  );
}

function isEducationComplete(education) {
  return Boolean(
    education.school.trim() &&
    education.degree.trim() &&
    education.start_date &&
    education.end_date
  );
}

function getCareerPreferencesCompletedCount(preferences) {
  return [
    preferences.desired_roles.length > 0,
    preferences.preferred_locations.length > 0,
    preferences.employment_types.length > 0,
    Boolean(preferences.work_setting),
    Boolean(preferences.salary_expectation),
    Boolean(preferences.notes),
  ].filter(Boolean).length;
}

function createSectionState() {
  return {
    basics: { status: "idle", message: "Changes save automatically" },
    experience: { status: "idle", message: "" },
    education: { status: "idle", message: "" },
    skills: { status: "idle", message: "" },
    careerPreferences: { status: "idle", message: "" },
  };
}

function validateProfileBasics(profile) {
  const normalizedPhone = profile.phone.replace(/\D/g, "");
  if (profile.phone.trim() && normalizedPhone.length !== 10) {
    return "Phone number must contain exactly 10 digits.";
  }

  if (profile.linkedin.trim()) {
    try {
      new URL(profile.linkedin);
    } catch {
      return "LinkedIn must be a valid URL.";
    }
  }
  return "";
}

function validateExperience(experience) {
  if (!experience.title.trim()) {
    return "Job title is required.";
  }
  if (!experience.company.trim()) {
    return "Company is required.";
  }
  if (experience.start_date && experience.end_date && !experience.is_current && experience.end_date < experience.start_date) {
    return "End date must be after the start date.";
  }
  return "";
}

function validateEducation(education) {
  if (!education.school.trim()) {
    return "School is required.";
  }
  if (!education.degree.trim()) {
    return "Degree is required.";
  }
  if (education.start_date && education.end_date && education.end_date < education.start_date) {
    return "Expected end month must be after the start month.";
  }
  return "";
}

function validateCareerPreferences(preferences) {
  const hasAnyPreference =
    preferences.desired_roles.length > 0 ||
    preferences.preferred_locations.length > 0 ||
    preferences.employment_types.length > 0 ||
    Boolean(preferences.work_setting) ||
    Boolean(preferences.salary_expectation) ||
    Boolean(preferences.notes);

  if (!hasAnyPreference) {
    return "Add at least one preference or use Clear Preferences.";
  }

  return "";
}

function getBasicsFieldErrors(profile) {
  const normalizedPhone = profile.phone.replace(/\D/g, "");
  return {
    phone: profile.phone.trim() && normalizedPhone.length !== 10,
    linkedin: profile.linkedin.trim() && validateProfileBasics(profile) ? true : false,
  };
}

function getExperienceFieldErrors(experience) {
  return {
    title: !experience.title.trim(),
    company: !experience.company.trim(),
    end_date: Boolean(
      experience.start_date &&
      experience.end_date &&
      !experience.is_current &&
      experience.end_date < experience.start_date
    ),
  };
}

function getEducationFieldErrors(education) {
  return {
    school: !education.school.trim(),
    degree: !education.degree.trim(),
    end_date: Boolean(education.start_date && education.end_date && education.end_date < education.start_date),
  };
}

function getSkillFieldErrors(skillValue, profileSkills, editingSkillIndex) {
  const normalizedSkill = skillValue.trim();
  return {
    skill: !normalizedSkill,
    duplicate: profileSkills.some(
      (skill, index) =>
        index !== editingSkillIndex && skill.toLowerCase() === normalizedSkill.toLowerCase()
    ),
  };
}

function getCareerPreferencesFieldErrors(preferences) {
  const hasAnyPreference =
    preferences.desired_roles.length > 0 ||
    preferences.preferred_locations.length > 0 ||
    preferences.employment_types.length > 0 ||
    Boolean(preferences.work_setting) ||
    Boolean(preferences.salary_expectation) ||
    Boolean(preferences.notes);

  return {
    desired_roles: !hasAnyPreference,
    preferred_locations: !hasAnyPreference,
    employment_types: !hasAnyPreference,
    work_setting: !hasAnyPreference,
    salary_expectation: !hasAnyPreference,
    notes: false,
  };
}

export default function Profile() {
  const { token, email } = useAuth();
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [saveError, setSaveError] = useState("");
  const [sectionState, setSectionState] = useState(createSectionState);
  const [validationErrors, setValidationErrors] = useState({
    basics: "",
    experience: "",
    education: "",
    skills: "",
    careerPreferences: "",
  });
  const [editingIndex, setEditingIndex] = useState(null);
  const [editingEducationIndex, setEditingEducationIndex] = useState(null);
  const [showExperienceForm, setShowExperienceForm] = useState(false);
  const [showEducationForm, setShowEducationForm] = useState(false);
  const [showSkillsForm, setShowSkillsForm] = useState(false);
  const [showCareerPreferencesForm, setShowCareerPreferencesForm] = useState(false);
  const [experienceDraft, setExperienceDraft] = useState(EMPTY_EXPERIENCE);
  const [educationDraft, setEducationDraft] = useState(EMPTY_EDUCATION);
  const [careerPreferencesDraft, setCareerPreferencesDraft] = useState(EMPTY_CAREER_PREFERENCES);
  const [skillDraft, setSkillDraft] = useState("");
  const [skillOptions, setSkillOptions] = useState([]);
  const [editingSkillIndex, setEditingSkillIndex] = useState(null);
  const hasLoadedProfile = useRef(false);
  const profileRef = useRef(EMPTY_PROFILE);
  const persistProfileRef = useRef(null);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    fetch("http://127.0.0.1:8000/profile", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data && Object.keys(data).length) {
          setProfile({
            ...EMPTY_PROFILE,
            ...data,
            experiences: Array.isArray(data.experiences) ? data.experiences.map(normalizeExperience) : [],
            educations: Array.isArray(data.educations) ? data.educations.map(normalizeEducation) : [],
            skills: Array.isArray(data.skills) ? data.skills : [],
            career_preferences: normalizeCareerPreferences(data.career_preferences),
          });
        }
        hasLoadedProfile.current = true;
      })
      .catch(() => {
        hasLoadedProfile.current = true;
      });
  }, [token]);

  useEffect(() => {
    fetch("http://127.0.0.1:8000/skills", {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        setSkillOptions(Array.isArray(data) ? data : []);
      })
      .catch(() => {});
  }, [token]);

  const filledBasics = BASELINE_FIELDS.filter((field) => (profile[field] || "").trim() !== "").length;
  const completedExperienceCount = profile.experiences.filter(isExperienceComplete).length;
  const completedEducationCount = profile.educations.filter(isEducationComplete).length;
  const completedCareerPreferences = getCareerPreferencesCompletedCount(profile.career_preferences);
  const completedSkills = profile.skills.length > 0 ? 1 : 0;

  const totalCompletionItems = BASELINE_FIELDS.length + 1 + 1 + 1 + 6;
  const completedItems =
    filledBasics +
    (completedExperienceCount > 0 ? 1 : 0) +
    (completedEducationCount > 0 ? 1 : 0) +
    completedSkills +
    completedCareerPreferences;
  const completion = Math.round((completedItems / totalCompletionItems) * 100);

  const setSectionFeedback = (section, status, message) => {
    setSectionState((currentState) => ({
      ...currentState,
      [section]: { status, message },
    }));
  };

  const clearSectionValidation = (section) => {
    setValidationErrors((currentErrors) => ({
      ...currentErrors,
      [section]: "",
    }));
  };

  const handleChange = (e) => {
    setSaveError("");
    clearSectionValidation(SECTION_KEYS.BASICS);
    setProfile((currentProfile) => ({ ...currentProfile, [e.target.name]: e.target.value }));
  };

  const persistProfile = async (nextProfile, section = SECTION_KEYS.BASICS) => {
    setSaveError("");
    setSectionFeedback(section, "saving", "Saving...");

    const response = await fetch("http://127.0.0.1:8000/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(nextProfile),
    });

    if (!response.ok) {
      let detail = "Unable to save profile.";
      try {
        const errorData = await response.json();
        detail = errorData.detail || detail;
      } catch {
        // Keep the fallback message if the response is not JSON.
      }
      setSaveError(detail);
      setSectionFeedback(section, "error", detail);
      return false;
    }

    setProfile(nextProfile);
    setSectionFeedback(section, "saved", "Saved");
    return true;
  };

  const ensureSkillExists = async (skillName) => {
    const normalizedSkill = skillName.trim();
    if (!normalizedSkill) {
      return false;
    }

    if (skillOptions.some((skill) => skill.toLowerCase() === normalizedSkill.toLowerCase())) {
      return true;
    }

    const response = await fetch("http://127.0.0.1:8000/skills", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: normalizedSkill }),
    });

    if (!response.ok) {
      let detail = "Unable to create skill.";
      try {
        const errorData = await response.json();
        detail = errorData.detail || detail;
      } catch {
        // Keep the fallback message if the response is not JSON.
      }
      setSaveError(detail);
      return false;
    }

    setSkillOptions((currentOptions) => {
      if (currentOptions.some((skill) => skill.toLowerCase() === normalizedSkill.toLowerCase())) {
        return currentOptions;
      }
      return [...currentOptions, normalizedSkill].sort((a, b) => a.localeCompare(b));
    });
    return true;
  };

  useEffect(() => {
    persistProfileRef.current = persistProfile;
  });

  useEffect(() => {
    if (!hasLoadedProfile.current) {
      return undefined;
    }

    const basicsValidationError = validateProfileBasics(profileRef.current);
    if (basicsValidationError) {
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        basics: basicsValidationError,
      }));
      setSectionFeedback(SECTION_KEYS.BASICS, "error", basicsValidationError);
      return undefined;
    }

    clearSectionValidation(SECTION_KEYS.BASICS);

    const timeoutId = window.setTimeout(() => {
      persistProfileRef.current?.(profileRef.current, SECTION_KEYS.BASICS);
    }, 500);

    return () => window.clearTimeout(timeoutId);
  }, [profile.name, profile.bio, profile.location, profile.phone, profile.linkedin]);

  const handleExperienceDraftChange = (e) => {
    setSaveError("");
    clearSectionValidation(SECTION_KEYS.EXPERIENCE);
    const { name, value, checked } = e.target;

    setExperienceDraft((currentDraft) => {
      if (name === "is_current") {
        return {
          ...currentDraft,
          is_current: checked,
          end_date: checked ? "" : currentDraft.end_date,
        };
      }

      return {
        ...currentDraft,
        [name]: value,
      };
    });
  };

  const handleEducationDraftChange = (e) => {
    setSaveError("");
    clearSectionValidation(SECTION_KEYS.EDUCATION);
    const { name, value } = e.target;

    setEducationDraft((currentDraft) => ({
      ...currentDraft,
      [name]: value,
    }));
  };

  const handleSkillDraftChange = (e) => {
    setSaveError("");
    clearSectionValidation(SECTION_KEYS.SKILLS);
    setSkillDraft(e.target.value);
  };

  const handleCareerPreferencesDraftChange = (e) => {
    setSaveError("");
    clearSectionValidation(SECTION_KEYS.CAREER_PREFERENCES);
    setCareerPreferencesDraft((currentDraft) => ({
      ...currentDraft,
      [e.target.name]: e.target.value,
    }));
  };

  const resetExperienceEditor = () => {
    setEditingIndex(null);
    setExperienceDraft(EMPTY_EXPERIENCE);
    setShowExperienceForm(false);
  };

  const resetEducationEditor = () => {
    setEditingEducationIndex(null);
    setEducationDraft(EMPTY_EDUCATION);
    setShowEducationForm(false);
  };

  const resetSkillsEditor = () => {
    setSkillDraft("");
    setEditingSkillIndex(null);
    setShowSkillsForm(false);
  };

  const resetCareerPreferencesEditor = () => {
    setCareerPreferencesDraft(normalizeCareerPreferences(profile.career_preferences));
    setShowCareerPreferencesForm(false);
  };

  const handleStartExperience = () => {
    setEditingIndex(null);
    setExperienceDraft(EMPTY_EXPERIENCE);
    setShowExperienceForm(true);
  };

  const handleStartEducation = () => {
    setEditingEducationIndex(null);
    setEducationDraft(EMPTY_EDUCATION);
    setShowEducationForm(true);
  };

  const handleStartSkill = () => {
    setSkillDraft("");
    setEditingSkillIndex(null);
    setShowSkillsForm(true);
  };

  const handleStartCareerPreferences = () => {
    setCareerPreferencesDraft(normalizeCareerPreferences(profile.career_preferences));
    setShowCareerPreferencesForm(true);
  };

  const handleEditExperience = (index) => {
    setEditingIndex(index);
    setExperienceDraft(normalizeExperience(profile.experiences[index]));
    setShowExperienceForm(true);
  };

  const handleDeleteExperience = async (index) => {
    setSaveError("");
    const nextProfile = {
      ...profile,
      experiences: profile.experiences.filter((_, experienceIndex) => experienceIndex !== index),
    };
    const didSave = await persistProfile(nextProfile, SECTION_KEYS.EXPERIENCE);

    if (editingIndex === index) {
      resetExperienceEditor();
    } else if (editingIndex !== null && editingIndex > index) {
      setEditingIndex((currentIndex) => currentIndex - 1);
    }

    if (!didSave) {
      setProfile(profile);
    }
  };

  const handleEditEducation = (index) => {
    setEditingEducationIndex(index);
    setEducationDraft(normalizeEducation(profile.educations[index]));
    setShowEducationForm(true);
  };

  const handleDeleteEducation = async (index) => {
    setSaveError("");
    const nextProfile = {
      ...profile,
      educations: profile.educations.filter((_, educationIndex) => educationIndex !== index),
    };
    const didSave = await persistProfile(nextProfile, SECTION_KEYS.EDUCATION);

    if (editingEducationIndex === index) {
      resetEducationEditor();
    } else if (editingEducationIndex !== null && editingEducationIndex > index) {
      setEditingEducationIndex((currentIndex) => currentIndex - 1);
    }

    if (!didSave) {
      setProfile(profile);
    }
  };

  const handleEditSkill = (index) => {
    setEditingSkillIndex(index);
    setSkillDraft(profile.skills[index] || "");
    setShowSkillsForm(true);
  };

  const handleDeleteSkill = async (index) => {
    setSaveError("");
    const nextProfile = {
      ...profile,
      skills: profile.skills.filter((_, skillIndex) => skillIndex !== index),
    };
    const didSave = await persistProfile(nextProfile, SECTION_KEYS.SKILLS);

    if (editingSkillIndex === index) {
      resetSkillsEditor();
    } else if (editingSkillIndex !== null && editingSkillIndex > index) {
      setEditingSkillIndex((currentIndex) => currentIndex - 1);
    }

    if (!didSave) {
      setProfile(profile);
    }
  };

  const handleDeleteCareerPreferences = async () => {
    setSaveError("");
    const nextProfile = {
      ...profile,
      career_preferences: EMPTY_CAREER_PREFERENCES,
    };
    clearSectionValidation(SECTION_KEYS.CAREER_PREFERENCES);
    const didSave = await persistProfile(nextProfile, SECTION_KEYS.CAREER_PREFERENCES);

    if (didSave) {
      setCareerPreferencesDraft(EMPTY_CAREER_PREFERENCES);
      setShowCareerPreferencesForm(false);
    }
  };

  const handleExperienceSubmit = async (e) => {
    e.preventDefault();
    const experienceError = validateExperience(experienceDraft);
    if (experienceError) {
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        experience: experienceError,
      }));
      setSectionFeedback(SECTION_KEYS.EXPERIENCE, "error", experienceError);
      return;
    }

    setSaveError("");
    clearSectionValidation(SECTION_KEYS.EXPERIENCE);
    const nextExperiences = [...profile.experiences];
    if (editingIndex !== null) {
      nextExperiences[editingIndex] = normalizeExperience(experienceDraft);
    } else {
      nextExperiences.push(normalizeExperience(experienceDraft));
    }

    const didSave = await persistProfile({ ...profile, experiences: nextExperiences }, SECTION_KEYS.EXPERIENCE);
    if (didSave) {
      resetExperienceEditor();
    }
  };

  const handleEducationSubmit = async (e) => {
    e.preventDefault();
    const educationError = validateEducation(educationDraft);
    if (educationError) {
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        education: educationError,
      }));
      setSectionFeedback(SECTION_KEYS.EDUCATION, "error", educationError);
      return;
    }

    setSaveError("");
    clearSectionValidation(SECTION_KEYS.EDUCATION);
    const nextEducations = [...profile.educations];
    if (editingEducationIndex !== null) {
      nextEducations[editingEducationIndex] = normalizeEducation(educationDraft);
    } else {
      nextEducations.push(normalizeEducation(educationDraft));
    }

    const didSave = await persistProfile({ ...profile, educations: nextEducations }, SECTION_KEYS.EDUCATION);
    if (didSave) {
      resetEducationEditor();
    }
  };

  const handleSkillSubmit = async (e) => {
    e.preventDefault();

    const normalizedSkill = skillDraft.trim();
    if (!normalizedSkill) {
      const skillError = "Skill name is required.";
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        skills: skillError,
      }));
      setSectionFeedback(SECTION_KEYS.SKILLS, "error", skillError);
      return;
    }

    const duplicateIndex = profile.skills.findIndex(
      (skill, index) =>
        index !== editingSkillIndex && skill.toLowerCase() === normalizedSkill.toLowerCase()
    );
    if (duplicateIndex !== -1) {
      const skillError = "That skill is already on your profile.";
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        skills: skillError,
      }));
      setSectionFeedback(SECTION_KEYS.SKILLS, "error", skillError);
      return;
    }

    setSaveError("");
    clearSectionValidation(SECTION_KEYS.SKILLS);
    const skillExists = await ensureSkillExists(normalizedSkill);
    if (!skillExists) {
      return;
    }
    const nextSkills = [...profile.skills];
    if (editingSkillIndex !== null) {
      nextSkills[editingSkillIndex] = normalizedSkill;
    } else {
      nextSkills.push(normalizedSkill);
    }

    const didSave = await persistProfile({ ...profile, skills: nextSkills }, SECTION_KEYS.SKILLS);
    if (didSave) {
      resetSkillsEditor();
    }
  };

  const handleCareerPreferencesSubmit = async (e) => {
    e.preventDefault();

    const normalizedPreferences = {
      desired_roles: parseListInput(careerPreferencesDraft.desired_roles),
      preferred_locations: parseListInput(careerPreferencesDraft.preferred_locations),
      employment_types: parseListInput(careerPreferencesDraft.employment_types),
      work_setting: careerPreferencesDraft.work_setting.trim(),
      salary_expectation: careerPreferencesDraft.salary_expectation.trim(),
      notes: careerPreferencesDraft.notes.trim(),
    };

    const preferencesError = validateCareerPreferences(normalizedPreferences);
    if (preferencesError) {
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        careerPreferences: preferencesError,
      }));
      setSectionFeedback(SECTION_KEYS.CAREER_PREFERENCES, "error", preferencesError);
      return;
    }

    setSaveError("");
    clearSectionValidation(SECTION_KEYS.CAREER_PREFERENCES);
    const didSave = await persistProfile({
      ...profile,
      career_preferences: normalizedPreferences,
    }, SECTION_KEYS.CAREER_PREFERENCES);

    if (didSave) {
      setCareerPreferencesDraft(normalizedPreferences);
      setShowCareerPreferencesForm(false);
    }
  };

  const addSkillFromSelection = async (selectedSkill) => {
    const normalizedSkill = selectedSkill.trim();
    if (!normalizedSkill) {
      return;
    }

    const duplicateIndex = profile.skills.findIndex(
      (skill, index) =>
        index !== editingSkillIndex && skill.toLowerCase() === normalizedSkill.toLowerCase()
    );
    if (duplicateIndex !== -1) {
      const skillError = "That skill is already on your profile.";
      setValidationErrors((currentErrors) => ({
        ...currentErrors,
        skills: skillError,
      }));
      setSectionFeedback(SECTION_KEYS.SKILLS, "error", skillError);
      return;
    }

    setSaveError("");
    clearSectionValidation(SECTION_KEYS.SKILLS);
    const skillExists = await ensureSkillExists(normalizedSkill);
    if (!skillExists) {
      return;
    }

    const nextSkills = [...profile.skills];
    if (editingSkillIndex !== null) {
      nextSkills[editingSkillIndex] = normalizedSkill;
    } else {
      nextSkills.push(normalizedSkill);
    }

    const didSave = await persistProfile({ ...profile, skills: nextSkills }, SECTION_KEYS.SKILLS);
    if (didSave) {
      resetSkillsEditor();
    }
  };

  const filteredSkillSuggestions = [...new Set([...skillOptions, ...profile.skills])]
    .filter((skill) => {
      const matchesQuery = skillDraft.trim()
        ? skill.toLowerCase().includes(skillDraft.trim().toLowerCase())
        : true;
      const alreadyAdded =
        editingSkillIndex === null
          ? profile.skills.some((profileSkill) => profileSkill.toLowerCase() === skill.toLowerCase())
          : profile.skills.some(
              (profileSkill, index) =>
                index !== editingSkillIndex && profileSkill.toLowerCase() === skill.toLowerCase()
            );
      return matchesQuery && !alreadyAdded;
    })
    .slice(0, 8);
  const shouldShowSkillSuggestions = skillDraft.trim().length > 0 && filteredSkillSuggestions.length > 0;
  const basicsFieldErrors = getBasicsFieldErrors(profile);
  const experienceFieldErrors = getExperienceFieldErrors(experienceDraft);
  const educationFieldErrors = getEducationFieldErrors(educationDraft);
  const skillFieldErrors = getSkillFieldErrors(skillDraft, profile.skills, editingSkillIndex);
  const normalizedCareerPreferencesDraft = {
    desired_roles: Array.isArray(careerPreferencesDraft.desired_roles)
      ? careerPreferencesDraft.desired_roles
      : parseListInput(careerPreferencesDraft.desired_roles || ""),
    preferred_locations: Array.isArray(careerPreferencesDraft.preferred_locations)
      ? careerPreferencesDraft.preferred_locations
      : parseListInput(careerPreferencesDraft.preferred_locations || ""),
    employment_types: Array.isArray(careerPreferencesDraft.employment_types)
      ? careerPreferencesDraft.employment_types
      : parseListInput(careerPreferencesDraft.employment_types || ""),
    work_setting: careerPreferencesDraft.work_setting || "",
    salary_expectation: careerPreferencesDraft.salary_expectation || "",
    notes: careerPreferencesDraft.notes || "",
  };
  const careerPreferencesFieldErrors = getCareerPreferencesFieldErrors(normalizedCareerPreferencesDraft);
  const renderSectionStatus = (section) => {
    const currentSection = sectionState[section];
    if (!currentSection?.message) {
      return null;
    }

    return (
      <span className={`section-status section-status-${currentSection.status}`}>
        {currentSection.message}
      </span>
    );
  };

  return (
    <div className="page">
      <h1 style={{ textAlign: "center" }}>Profile</h1>
      {email && (
        <p style={{ color: "var(--text-muted)", fontSize: "14px", marginBottom: "16px", textAlign: "center" }}>
          Logged in as <strong style={{ color: "var(--text-strong)" }}>{email}</strong>
        </p>
      )}

      <div style={{ marginBottom: "24px", display: "grid", justifyItems: "center", textAlign: "center" }}>
        <p style={{ marginBottom: "8px", fontSize: "14px" }}>
          Profile completion: <strong style={{ color: "var(--text-strong)" }}>{completion}%</strong>
          <span style={{ color: "var(--text-muted)" }}> ({completedItems}/{totalCompletionItems} items)</span>
        </p>
        <div className="progress-track">
          <div className={`progress-fill${completion === 100 ? " complete" : ""}`} style={{ width: `${completion}%` }} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <div className="form-group" style={{ maxWidth: "100%" }}>
          <input name="name" placeholder="Full Name" value={profile.name} onChange={handleChange} />
          <input name="bio" placeholder="Bio" value={profile.bio} onChange={handleChange} />
          <input name="location" placeholder="Location" value={profile.location} onChange={handleChange} />
          <input
            name="phone"
            placeholder="Phone"
            value={profile.phone}
            onChange={handleChange}
            className={basicsFieldErrors.phone ? "input-error" : ""}
          />
          <input
            name="linkedin"
            placeholder="LinkedIn URL"
            value={profile.linkedin}
            onChange={handleChange}
            className={basicsFieldErrors.linkedin ? "input-error" : ""}
          />

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: "8px",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            {renderSectionStatus(SECTION_KEYS.BASICS)}
          </div>
        </div>
        {validationErrors.basics && <p className="msg-error">{validationErrors.basics}</p>}
        {saveError && sectionState.basics.status === "error" && <p className="msg-error">{saveError}</p>}
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <div style={{ marginBottom: "16px" }}>
          <div className="section-header">
            <div>
              <h2 style={{ marginBottom: "4px" }}>Experience</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                Add, edit, and remove your work history.
              </p>
            </div>
            <div className="section-actions">
              {renderSectionStatus(SECTION_KEYS.EXPERIENCE)}
              <button type="button" onClick={handleStartExperience}>
                Add Experience
              </button>
            </div>
          </div>
        </div>

        {showExperienceForm && (
          <form onSubmit={handleExperienceSubmit} className="form-group" style={{ maxWidth: "100%", marginBottom: "20px" }}>
            <div className="experience-grid">
              <input
                name="title"
                placeholder="Job Title"
                value={experienceDraft.title}
                onChange={handleExperienceDraftChange}
                className={experienceFieldErrors.title ? "input-error" : ""}
              />
              <input
                name="company"
                placeholder="Company"
                value={experienceDraft.company}
                onChange={handleExperienceDraftChange}
                className={experienceFieldErrors.company ? "input-error" : ""}
              />
              <input
                name="location"
                placeholder="Location"
                value={experienceDraft.location}
                onChange={handleExperienceDraftChange}
              />
              <input
                name="start_date"
                type="date"
                value={experienceDraft.start_date}
                onChange={handleExperienceDraftChange}
              />
              <input
                name="end_date"
                type="date"
                value={experienceDraft.end_date}
                onChange={handleExperienceDraftChange}
                disabled={experienceDraft.is_current}
                className={experienceFieldErrors.end_date ? "input-error" : ""}
              />
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", color: "var(--text-strong)" }}>
              <input
                name="is_current"
                type="checkbox"
                checked={experienceDraft.is_current}
                onChange={handleExperienceDraftChange}
                style={{ width: "auto" }}
              />
              I currently work here
            </label>

            <textarea
              name="description"
              placeholder="What did you work on?"
              rows="4"
              value={experienceDraft.description}
              onChange={handleExperienceDraftChange}
            />

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button type="submit">
                {editingIndex !== null ? "Update Experience" : "Add Experience"}
              </button>
              <button type="button" className="btn-secondary" onClick={resetExperienceEditor}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {validationErrors.experience && <p className="msg-error">{validationErrors.experience}</p>}
        {saveError && sectionState.experience.status === "error" && <p className="msg-error">{saveError}</p>}

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {profile.experiences.length === 0 && (
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              No experience entries yet.
            </p>
          )}

          {profile.experiences.map((experience, index) => (
            <div key={`${experience.title}-${experience.company}-${index}`} className="experience-card">
              <div style={{ flex: 1 }}>
                <h3 style={{ marginBottom: "4px" }}>{experience.title || "Untitled Role"}</h3>
                <p style={{ color: "var(--text-strong)", fontSize: "14px", marginBottom: "4px" }}>
                  {experience.company || "Unknown Company"}
                </p>
                {(experience.start_date || experience.end_date || experience.is_current) && (
                  <p style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "4px" }}>
                    {formatExperienceDate(experience.start_date) || "Start"} - {experience.is_current ? "Present" : (formatExperienceDate(experience.end_date) || "Present")}
                  </p>
                )}
                {experience.location && (
                  <p style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "8px" }}>
                    {experience.location}
                  </p>
                )}
                {experience.description && (
                  <p style={{ fontSize: "14px", whiteSpace: "pre-wrap" }}>{experience.description}</p>
                )}
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button type="button" className="btn-secondary" onClick={() => handleEditExperience(index)}>
                  Edit
                </button>
                <button type="button" className="btn-danger" onClick={() => handleDeleteExperience(index)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <div style={{ marginBottom: "16px" }}>
          <div className="section-header">
            <div>
              <h2 style={{ marginBottom: "4px" }}>Education</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                Add, edit, and remove your education history.
              </p>
            </div>
            <div className="section-actions">
              {renderSectionStatus(SECTION_KEYS.EDUCATION)}
              <button type="button" onClick={handleStartEducation}>
                Add Education
              </button>
            </div>
          </div>
        </div>

        {showEducationForm && (
          <form onSubmit={handleEducationSubmit} className="form-group" style={{ maxWidth: "100%", marginBottom: "20px" }}>
            <div className="experience-grid">
              <input
                name="school"
                placeholder="School"
                value={educationDraft.school}
                onChange={handleEducationDraftChange}
                className={educationFieldErrors.school ? "input-error" : ""}
              />
              <input
                name="degree"
                placeholder="Degree"
                value={educationDraft.degree}
                onChange={handleEducationDraftChange}
                className={educationFieldErrors.degree ? "input-error" : ""}
              />
              <input
                name="field_of_study"
                placeholder="Field of Study"
                value={educationDraft.field_of_study}
                onChange={handleEducationDraftChange}
              />
              <input
                name="location"
                placeholder="Location"
                value={educationDraft.location}
                onChange={handleEducationDraftChange}
              />
              <label className="field-stack">
                <span>Start Month/Year</span>
                <input
                  name="start_date"
                  type="month"
                  value={educationDraft.start_date}
                  onChange={handleEducationDraftChange}
                />
              </label>
              <label className="field-stack">
                <span>Expected End Month/Year</span>
                <input
                  name="end_date"
                  type="month"
                  value={educationDraft.end_date}
                  onChange={handleEducationDraftChange}
                  className={educationFieldErrors.end_date ? "input-error" : ""}
                />
              </label>
            </div>

            <textarea
              name="description"
              placeholder="Highlights, coursework, honors, or activities"
              rows="4"
              value={educationDraft.description}
              onChange={handleEducationDraftChange}
            />

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button type="submit">
                {editingEducationIndex !== null ? "Update Education" : "Add Education"}
              </button>
              <button type="button" className="btn-secondary" onClick={resetEducationEditor}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {validationErrors.education && <p className="msg-error">{validationErrors.education}</p>}
        {saveError && sectionState.education.status === "error" && <p className="msg-error">{saveError}</p>}

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {profile.educations.length === 0 && (
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              No education entries yet.
            </p>
          )}

          {profile.educations.map((education, index) => (
            <div key={`${education.school}-${education.degree}-${index}`} className="experience-card">
              <div style={{ flex: 1 }}>
                <h3 style={{ marginBottom: "4px" }}>{education.school || "Untitled School"}</h3>
                <p style={{ color: "var(--text-strong)", fontSize: "14px", marginBottom: "4px" }}>
                  {education.degree || "Unknown Degree"}
                  {education.field_of_study ? `, ${education.field_of_study}` : ""}
                </p>
                {(education.start_date || education.end_date) && (
                  <p style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "4px" }}>
                    {formatExperienceDate(education.start_date) || "Start"} - {formatExperienceDate(education.end_date) || "Expected End"}
                  </p>
                )}
                {education.location && (
                  <p style={{ color: "var(--text-muted)", fontSize: "13px", marginBottom: "8px" }}>
                    {education.location}
                  </p>
                )}
                {education.description && (
                  <p style={{ fontSize: "14px", whiteSpace: "pre-wrap" }}>{education.description}</p>
                )}
              </div>

              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                <button type="button" className="btn-secondary" onClick={() => handleEditEducation(index)}>
                  Edit
                </button>
                <button type="button" className="btn-danger" onClick={() => handleDeleteEducation(index)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <div style={{ marginBottom: "16px" }}>
          <div className="section-header">
            <div>
              <h2 style={{ marginBottom: "4px" }}>Skills</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                Search existing skills from the dropdown or add a new one if it is not listed.
              </p>
            </div>
            <div className="section-actions">
              {renderSectionStatus(SECTION_KEYS.SKILLS)}
              <button type="button" onClick={handleStartSkill}>
                Add Skill
              </button>
            </div>
          </div>
        </div>

        {showSkillsForm && (
          <form onSubmit={handleSkillSubmit} className="form-group" style={{ maxWidth: "100%", marginBottom: "20px" }}>
            <div className="skills-search-wrap">
              <input
                name="skill"
                placeholder="Search or add a skill"
                value={skillDraft}
                onChange={handleSkillDraftChange}
                autoComplete="off"
                className={skillFieldErrors.skill || skillFieldErrors.duplicate ? "input-error" : ""}
              />
              {shouldShowSkillSuggestions && (
                <div className="skills-dropdown">
                  {filteredSkillSuggestions.map((skill) => (
                    <button
                      key={skill}
                      type="button"
                      className="skills-dropdown-item"
                      onClick={() => addSkillFromSelection(skill)}
                    >
                      {skill}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {skillDraft.trim() && !filteredSkillSuggestions.some((skill) => skill.toLowerCase() === skillDraft.trim().toLowerCase()) && (
              <p className="msg-info" style={{ marginTop: "0" }}>
                Press add to create "{skillDraft.trim()}" as a new skill.
              </p>
            )}

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button type="submit">
                {editingSkillIndex !== null ? "Update Skill" : "Add Skill"}
              </button>
              <button type="button" className="btn-secondary" onClick={resetSkillsEditor}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {validationErrors.skills && <p className="msg-error">{validationErrors.skills}</p>}
        {saveError && sectionState.skills.status === "error" && <p className="msg-error">{saveError}</p>}

        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {profile.skills.length === 0 && (
            <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
              No skills added yet.
            </p>
          )}

          {profile.skills.length > 0 && (
            <div className="skills-list">
              {profile.skills.map((skill, index) => (
                <button
                  key={`${skill}-${index}`}
                  type="button"
                  className="skill-chip"
                  onClick={() => handleEditSkill(index)}
                >
                  <span>{skill}</span>
                  <span
                    role="button"
                    tabIndex={0}
                    className="skill-chip-remove"
                    onClick={(event) => {
                      event.stopPropagation();
                      handleDeleteSkill(index);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        event.stopPropagation();
                        handleDeleteSkill(index);
                      }
                    }}
                  >
                    x
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: "24px" }}>
        <div style={{ marginBottom: "16px" }}>
          <div className="section-header">
            <div>
              <h2 style={{ marginBottom: "4px" }}>Career Preferences</h2>
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                Add the roles, locations, and work setup you are targeting next.
              </p>
            </div>
            <div className="section-actions">
              {renderSectionStatus(SECTION_KEYS.CAREER_PREFERENCES)}
              <button type="button" onClick={handleStartCareerPreferences}>
                {profile.career_preferences.desired_roles.length ||
                profile.career_preferences.preferred_locations.length ||
                profile.career_preferences.employment_types.length ||
                profile.career_preferences.work_setting ||
                profile.career_preferences.salary_expectation ||
                profile.career_preferences.notes
                  ? "Edit Preferences"
                  : "Add Preferences"}
              </button>
            </div>
          </div>
        </div>

        {showCareerPreferencesForm && (
          <form onSubmit={handleCareerPreferencesSubmit} className="form-group" style={{ maxWidth: "100%", marginBottom: "20px" }}>
            <label className="field-stack">
              <span>Desired Roles</span>
              <input
                name="desired_roles"
                placeholder="Software Engineer, Product Manager"
                value={Array.isArray(careerPreferencesDraft.desired_roles) ? formatListOutput(careerPreferencesDraft.desired_roles) : careerPreferencesDraft.desired_roles}
                onChange={handleCareerPreferencesDraftChange}
                className={careerPreferencesFieldErrors.desired_roles ? "input-error" : ""}
              />
            </label>
            <label className="field-stack">
              <span>Preferred Locations</span>
              <input
                name="preferred_locations"
                placeholder="Remote, New York, NY"
                value={Array.isArray(careerPreferencesDraft.preferred_locations) ? formatListOutput(careerPreferencesDraft.preferred_locations) : careerPreferencesDraft.preferred_locations}
                onChange={handleCareerPreferencesDraftChange}
                className={careerPreferencesFieldErrors.preferred_locations ? "input-error" : ""}
              />
            </label>
            <label className="field-stack">
              <span>Employment Types</span>
              <input
                name="employment_types"
                placeholder="Full-time, Internship"
                value={Array.isArray(careerPreferencesDraft.employment_types) ? formatListOutput(careerPreferencesDraft.employment_types) : careerPreferencesDraft.employment_types}
                onChange={handleCareerPreferencesDraftChange}
                className={careerPreferencesFieldErrors.employment_types ? "input-error" : ""}
              />
            </label>
            <label className="field-stack">
              <span>Work Setting</span>
              <select
                name="work_setting"
                value={careerPreferencesDraft.work_setting}
                onChange={handleCareerPreferencesDraftChange}
                className={careerPreferencesFieldErrors.work_setting ? "input-error" : ""}
              >
                <option value="">Select a preference</option>
                <option value="Remote">Remote</option>
                <option value="Hybrid">Hybrid</option>
                <option value="On-site">On-site</option>
                <option value="Flexible">Flexible</option>
              </select>
            </label>
            <label className="field-stack">
              <span>Salary Expectation</span>
              <input
                name="salary_expectation"
                placeholder="$100k+, Negotiable"
                value={careerPreferencesDraft.salary_expectation}
                onChange={handleCareerPreferencesDraftChange}
                className={careerPreferencesFieldErrors.salary_expectation ? "input-error" : ""}
              />
            </label>
            <label className="field-stack">
              <span>Notes</span>
              <textarea
                name="notes"
                placeholder="Team size, mission, industry, or anything else you care about"
                rows="4"
                value={careerPreferencesDraft.notes}
                onChange={handleCareerPreferencesDraftChange}
                className={careerPreferencesFieldErrors.notes ? "input-error" : ""}
              />
            </label>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button type="submit">Save Preferences</button>
              <button type="button" className="btn-secondary" onClick={resetCareerPreferencesEditor}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {validationErrors.careerPreferences && <p className="msg-error">{validationErrors.careerPreferences}</p>}
        {saveError && sectionState.careerPreferences.status === "error" && <p className="msg-error">{saveError}</p>}

        <div className="career-preferences-summary">
          {profile.career_preferences.desired_roles.length > 0 && (
            <p><strong>Desired roles:</strong> {formatListOutput(profile.career_preferences.desired_roles)}</p>
          )}
          {profile.career_preferences.preferred_locations.length > 0 && (
            <p><strong>Preferred locations:</strong> {formatListOutput(profile.career_preferences.preferred_locations)}</p>
          )}
          {profile.career_preferences.employment_types.length > 0 && (
            <p><strong>Employment types:</strong> {formatListOutput(profile.career_preferences.employment_types)}</p>
          )}
          {profile.career_preferences.work_setting && (
            <p><strong>Work setting:</strong> {profile.career_preferences.work_setting}</p>
          )}
          {profile.career_preferences.salary_expectation && (
            <p><strong>Salary expectation:</strong> {profile.career_preferences.salary_expectation}</p>
          )}
          {profile.career_preferences.notes && (
            <p><strong>Notes:</strong> {profile.career_preferences.notes}</p>
          )}
          {!profile.career_preferences.desired_roles.length &&
            !profile.career_preferences.preferred_locations.length &&
            !profile.career_preferences.employment_types.length &&
            !profile.career_preferences.work_setting &&
            !profile.career_preferences.salary_expectation &&
            !profile.career_preferences.notes && (
              <p style={{ color: "var(--text-muted)", fontSize: "14px" }}>
                No career preferences added yet.
              </p>
            )}
        </div>

        {(profile.career_preferences.desired_roles.length > 0 ||
          profile.career_preferences.preferred_locations.length > 0 ||
          profile.career_preferences.employment_types.length > 0 ||
          profile.career_preferences.work_setting ||
          profile.career_preferences.salary_expectation ||
          profile.career_preferences.notes) && (
          <div style={{ marginTop: "16px" }}>
            <button type="button" className="btn-danger" onClick={handleDeleteCareerPreferences}>
              Clear Preferences
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
