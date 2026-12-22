export type Theme = "light" | "dark";

export const THEME_KEY = "fleethud-theme";
export const THEME_GROUND: Record<Theme, string> = { light: "#f4f1ea", dark: "#191714" };

/**
 * Runs inline in <head>, before first paint. Light unless the visitor chose dark here before:
 * the OS preference is ignored on purpose, because light is the product default.
 */
export const THEME_BOOT_SCRIPT = `(function(){var d=document.documentElement,t="light";try{if(localStorage.getItem("${THEME_KEY}")==="dark")t="dark"}catch(e){}d.dataset.theme=t;d.classList.add("js");if(t==="dark")document.querySelector('meta[name="theme-color"]').content="${THEME_GROUND.dark}"})()`;

export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

export function applyTheme(theme: Theme, persist: boolean) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_GROUND[theme]);
  if (!persist) return;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private browsing can refuse storage; the choice then lasts for this page only.
  }
}
