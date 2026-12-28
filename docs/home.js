(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const root = document.documentElement;
  const button = el("homePlay"), audio = el("homeAudio"), input = el("query");
  const settings = el("aiSettings"), toggle = el("toggleTheme");
  const slider = document.querySelector(".glass-slider"), tabs = slider.parentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  function measure() {
    const a = tabs.querySelector("[aria-current]");
    slider.style.transform = "translateX(" + a.offsetLeft + "px)";
    slider.style.width = a.offsetWidth + "px";
  }
  function setThemeLabel() {
    const dark = root.dataset.theme === "dark";
    toggle.setAttribute("aria-label", dark ? "切换到浅色模式" : "切换到深色模式");
    toggle.setAttribute("aria-pressed", String(dark));
  }
  toggle.addEventListener("click", () => {
    root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("wrs-theme", root.dataset.theme); } catch {}
    setThemeLabel();
  });
  setThemeLabel();
  function closeSettings(e) {
    if (settings.open && !settings.contains(e.target)) settings.open = false;
  }
  window.addEventListener("pointerdown", closeSettings, true);
  window.addEventListener("focusin", closeSettings);
  window.addEventListener("keydown", e => {
    if (settings.open && e.key === "Escape") {
      settings.open = false;
      el("aiSummary").focus();
      e.preventDefault();
    }
    if (e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey && !el("lookupPage").hidden &&
        !e.target.closest("input,textarea,[contenteditable]")) {
      e.preventDefault();
      input.focus();
    }
  });
  for (const id of ["toggleTrace", "showCredits"]) {
    const control = el(id), panel = el(control.getAttribute("aria-controls"));
    control.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      control.setAttribute("aria-expanded", String(!panel.hidden));
      if (!panel.hidden && id === "showCredits") control.scrollIntoView({block:"start",behavior:reduce.matches?"instant":"smooth"});
    });
  }
  const nodes = document.querySelectorAll(".flow-node");
  for (const control of nodes) {
    control.setAttribute("aria-controls", "stepDetails");
    control.setAttribute("aria-pressed", String(!el(control.dataset.step).hidden));
    control.addEventListener("click", () => {
      for (const other of nodes) {
        const selected = other === control;
        el(other.dataset.step).hidden = !selected;
        other.setAttribute("aria-pressed", String(selected));
      }
    });
  }
  const shine = e => {
    const parent = e.target.closest(".glass-surface");
    if (parent && !reduce.matches && e.pointerType === "mouse")
      parent.style.setProperty("--shine-x", e.clientX - parent.getBoundingClientRect().left + "px");
  };
  document.addEventListener("pointermove", shine, {passive:true});
  for (const c of document.querySelectorAll(".glass-surface")) {
    const lens = document.createElement("span");
    lens.className = "nav-lens";
    lens.setAttribute("aria-hidden", "true");
    lens.append(document.createElement("span"));
    lens.firstChild.className = "nav-gloss";
    c.append(lens);
  }
  let frame;
  const waveform = el("waveform");
  function wave() {
    const pct = audio.duration ? audio.currentTime / audio.duration : 0;
    waveform.style.setProperty("--played", 100 * pct + "%");
    if (!audio.paused && !audio.ended && !reduce.matches) frame = requestAnimationFrame(wave);
  }
  function updatePlayer() {
    const active = !audio.paused && !audio.ended;
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", (active ? "停止" : "播放") + "「瞓覺覺豬」fan3 gaau4 gaau1 zyu1");
    button.querySelector("path").setAttribute("d", active ? "M7 7h10v10H7Z" : "M8 5 19 12 8 19Z");
    cancelAnimationFrame(frame);
    if (active) wave();
    else waveform.style.removeProperty("--played");
  }
  for (const kind of ["play", "pause", "ended"]) audio.addEventListener(kind, updatePlayer);
  button.addEventListener("click", async () => {
    el("homeAudioStatus").textContent = "";
    if (!audio.paused) { audio.pause(); return; }
    audio.currentTime = 0;
    try { await audio.play(); }
    catch (err) { if (err.name !== "AbortError") el("homeAudioStatus").textContent = "未能播放，请再试一次。"; }
  });
  window.addEventListener("pagehide", () => audio.pause());

  let lookup, lastQuery, lastContext, queued;
  function send(query, force = false,context="") {
    input.value = query;
    el("clearQuery").hidden = !input.value;
    if (lastQuery === query && lastContext===context && !force) return;
    lastQuery = query;lastContext=context;
    const args=[query,{context,interactive:force}];
    if (lookup) { lookup(...args); return; }
    queued = query ? args : null;
    el("homeEntry").hidden = !!query;
    el("progress").textContent = query ? "正在载入词典索引…" : "";
  }
  window.onLookupReady = fn => {
    lookup = fn;
    if (queued) lookup(...queued);
    else el("progress").textContent = "";
  };
  function go(url, push = true, refresh = false) {
    const prior = new URL(location.href);
    if (push && url.href !== prior.href) history.pushState(null, "", url);
    const method = url.hash === "#method";
    const q = url.searchParams.get("q") || "";
    const paneChange = el("lookupPage").hidden !== method;
    el("lookupPage").hidden = method;
    el("methodPage").hidden = !method;
    document.title = (method ? "查询原理" : q ? q : "粤语怎么说") + " · Cantonese Lookup";
    for (const a of tabs.querySelectorAll("a")) a.removeAttribute("aria-current");
    el(method ? "methodTab" : "lookupTab").setAttribute("aria-current", "page");
    measure();
    if (method || q) audio.pause();
    if (paneChange) {
      window.dispatchEvent(new Event("panechange"));
      window.scrollTo(0,0);
    }
    const target = new URL(location.href);
    target.hash = "";
    el("lookupTab").href = target.href;
    el("backToQuery").href = target.href;
    el("methodTab").href = target.href + "#method";
    const context=url.searchParams.get("context") || "";
    if (!method && (refresh || q !== lastQuery || context!==lastContext)) send(q, refresh, context);
  }
  function search(query) {
    if (query.length>48 || /[|{}\[\]<>\u0000-\u001f]/.test(query.normalize("NFKC"))) {
      send(query,true);
      return;
    }
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.delete("context");
    if (query) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    go(url, true, true);
  }
  el("searchForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!input.value.trim()) { input.focus(); return; }
    search(input.value.trim());
  });
  document.addEventListener("click", e => {
    const a = e.target.closest('a[data-word],a[href="#method"],#methodTab,#lookupTab,#backToQuery');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(new URL(a.href), true, a.hasAttribute("data-word"));
  });
  el("clearQuery").addEventListener("click", () => { search(""); input.focus(); });
  input.addEventListener("input", () => {
    el("clearQuery").hidden = !input.value;
    if (!input.value && lastQuery) search("");
  });
  window.addEventListener("popstate", () => go(new URL(location.href), false));
  go(new URL(location.href), false);
  const resize = new ResizeObserver(measure);
  resize.observe(tabs);
  for (const t of tabs.querySelectorAll("a")) resize.observe(t);
  document.fonts.ready.then(measure);
  requestAnimationFrame(() => requestAnimationFrame(() => tabs.classList.add("ready")));
})();
