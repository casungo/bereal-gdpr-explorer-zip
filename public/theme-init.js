(() => {
  let savedTheme;
  try {
    savedTheme = window.localStorage.getItem("theme");
  } catch {
    // Storage can be blocked by browser settings.
  }

  const theme =
    savedTheme === "bereal-dark" ||
    savedTheme === "halloween" ||
    savedTheme === "dark"
      ? "bereal-dark"
      : savedTheme === "bereal-light" ||
          savedTheme === "autumn" ||
          savedTheme === "light"
        ? "bereal-light"
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "bereal-dark"
          : "bereal-light";
  document.documentElement.setAttribute("data-theme", theme);
})();
