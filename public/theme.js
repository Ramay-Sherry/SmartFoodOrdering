const themeKey = "smartbite-theme";
const storedTheme = localStorage.getItem(themeKey);
const initialTheme = storedTheme === "dark" ? "dark" : "light";

document.documentElement.dataset.theme = initialTheme;

function updateThemeToggle(button, theme) {
  const isDark = theme === "dark";
  button.querySelector(".theme-toggle-icon").textContent = isDark ? "☀" : "☾";
  button.querySelector(".theme-toggle-label").textContent = isDark ? "Light" : "Dark";
  button.setAttribute("aria-label", `Switch to ${isDark ? "light" : "dark"} theme`);
  button.setAttribute("aria-pressed", String(isDark));
  button.title = `Switch to ${isDark ? "light" : "dark"} theme`;
}

function initializeThemeToggles() {
  const buttons = document.querySelectorAll(".theme-toggle");
  buttons.forEach((button) => {
    updateThemeToggle(button, initialTheme);
    button.addEventListener("click", () => {
      const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = nextTheme;
      localStorage.setItem(themeKey, nextTheme);
      buttons.forEach((themeButton) => updateThemeToggle(themeButton, nextTheme));
    });
  });
}

document.addEventListener("DOMContentLoaded", initializeThemeToggles);
