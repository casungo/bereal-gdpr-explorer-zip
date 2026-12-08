import { writable } from "svelte/store";

export type Theme = "bereal-light" | "bereal-dark";

function normalizeTheme(theme: string | null): Theme | null {
  if (theme === "bereal-light" || theme === "autumn" || theme === "light") {
    return "bereal-light";
  }

  if (theme === "bereal-dark" || theme === "halloween" || theme === "dark") {
    return "bereal-dark";
  }

  return null;
}

function getSavedTheme(): Theme | null {
  try {
    return normalizeTheme(window.localStorage.getItem("theme"));
  } catch {
    return null;
  }
}

function createThemeStore() {
  const darkPreference =
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : undefined;
  let unsavedTheme: Theme | null = null;
  const getTheme = (): Theme =>
    unsavedTheme ??
    (darkPreference && getSavedTheme()) ??
    (darkPreference?.matches ? "bereal-dark" : "bereal-light");
  let currentTheme = getTheme();
  const { subscribe, set } = writable(currentTheme);

  function applyTheme(theme: Theme) {
    currentTheme = theme;
    if (darkPreference) {
      document.documentElement.setAttribute("data-theme", theme);
    }
    set(theme);
  }

  function selectTheme(theme: Theme) {
    if (darkPreference) {
      try {
        window.localStorage.setItem("theme", theme);
        unsavedTheme = null;
      } catch {
        unsavedTheme = theme;
      }
    }
    applyTheme(theme);
  }

  function syncTheme() {
    applyTheme(getTheme());
  }

  return {
    subscribe,
    set: selectTheme,
    toggle: () =>
      selectTheme(
        currentTheme === "bereal-light" ? "bereal-dark" : "bereal-light",
      ),
    init: () => {
      darkPreference?.addEventListener("change", syncTheme);
      syncTheme();
    },
  };
}

export const themeStore = createThemeStore();
