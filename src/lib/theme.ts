/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

export type Theme = "light" | "dark";

const STORAGE_KEY = "qsim.theme";

// Storage access throws outright in some privacy modes, so every read and
// write is guarded: losing the saved preference is acceptable, failing to
// render the app is not.
function readStoredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : null;
  } catch {
    return null;
  }
}

export function getPreferredTheme(): Theme {
  const stored = readStoredTheme();
  if (stored) return stored;
  return "light";
}

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "dark") root.classList.add("dark");
  else root.classList.remove("dark");
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // Preference simply will not persist for this session.
  }
}

export function toggleTheme(): Theme {
  const next: Theme = document.documentElement.classList.contains("dark")
    ? "light"
    : "dark";
  applyTheme(next);
  return next;
}

export function initTheme(): Theme {
  const theme = getPreferredTheme();
  applyTheme(theme);
  return theme;
}
