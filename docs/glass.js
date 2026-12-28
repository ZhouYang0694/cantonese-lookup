// Shared by the page controls and buttons created while looking up a word.
// Match the catalog's lens() markup. The lens is decorative and never a hit target.
const withGlass = (() => {
  "use strict";
  const lens = document.createElement("span");
  lens.className = "nav-lens";
  lens.setAttribute("aria-hidden", "true");
  lens.append(document.createElement("span"));
  lens.firstChild.className = "nav-gloss";

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  function shine(event) {
    if (event.pointerType !== "mouse" || reduced.matches) return;
    const surface = event.currentTarget;
    const rect = surface.getBoundingClientRect();
    surface.style.setProperty("--shine-x", event.clientX - rect.left + "px");
    surface.style.setProperty("--shine-y", event.clientY - rect.top + "px");
  }
  function attach(surface) {
    surface.classList.add("glass-surface");
    surface.append(lens.cloneNode(true));
    surface.addEventListener("pointermove", shine);
    return surface;
  }
  document.querySelectorAll(".glass-surface").forEach(attach);
  return attach;
})();
