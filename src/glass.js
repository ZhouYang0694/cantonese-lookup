// scripts/sync_glass.py inserts the catalog lens and the site's event handlers.
const withGlass = (() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const lens = document.createElement("template");
  lens.innerHTML = "__CATALOG_LENS__";

  function attach(surface) {
    if (surface.querySelector(":scope > .nav-lens")) return surface;
    surface.classList.add("glass-surface");
    const layer = lens.content.firstElementChild.cloneNode(true);
    if (surface.matches(".glass-header > *")) {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 0;
      layer.prepend(canvas);
    }
    surface.append(layer);
    /*SHINE*/
    return surface;
  }
  document.querySelectorAll(".glass-surface").forEach(attach);
  /*WAVE*/
  return attach;
})();
