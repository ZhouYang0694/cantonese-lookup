// Share the personal site's light/dark preference when hosted on the same origin.
(() => {
  let theme;
  try { theme = localStorage.getItem("wrs-theme"); } catch {}
  document.documentElement.dataset.theme = ["light", "dark"].includes(theme) ? theme :
    matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light";
})();
