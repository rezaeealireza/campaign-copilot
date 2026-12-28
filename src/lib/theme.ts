export const THEME_STORAGE_KEY = "cc-theme";
export const THEME_CHANGE_EVENT = "cc-theme-change";

export type Theme = "light" | "dark";

/**
 * Static, trusted bootstrap script that applies the saved (or system) theme before first paint.
 * It never reads anything other than the theme preference.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var stored=window.localStorage.getItem("${THEME_STORAGE_KEY}");var theme=stored==="light"||stored==="dark"?stored:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=theme;}catch(error){document.documentElement.dataset.theme="light";}})();`;

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}
