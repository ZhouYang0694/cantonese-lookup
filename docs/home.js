(() => {
  "use strict";
  const el = id => document.getElementById(id);
  const root = document.documentElement;
  const button = el("homePlay"), audio = el("homeAudio"), input = el("query");
  const settings = el("aiSettings"), toggle = el("toggleTheme");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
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
  const credits = el("credits"), showCredits = el("showCredits");
  showCredits.addEventListener("click", () => {
    credits.hidden = !credits.hidden;
    showCredits.setAttribute("aria-expanded", String(!credits.hidden));
    if (!credits.hidden) showCredits.scrollIntoView({block:"start",behavior:reduce.matches?"instant":"smooth"});
  });
  // Match the catalog label's click target without activating the clear or submit button.
  for (const row of document.querySelectorAll(".section-search")) {
    row.addEventListener("click", event => {
      if (!event.target.closest("button,input,textarea")) row.querySelector("input,textarea")?.focus();
    });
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
    updateInput();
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
    el("backToQuery").hidden = !method;
    if (method || q) audio.pause();
    if (paneChange) {
      window.dispatchEvent(new Event("panechange"));
      window.scrollTo(0,0);
    }
    const target = new URL(location.href);
    target.hash = "";
    el("backToQuery").href = target.href;
    document.querySelector(".back-to-query").href = target.href;
    const context=url.searchParams.get("context") || "";
    if (!method && (refresh || q !== lastQuery || context!==lastContext)) send(q, refresh, context);
  }
  function search(query) {
    const normalized=query.normalize("NFKC").trim();
    if (!normalized || normalized.length>48 || /[|{}\[\]<>\u0000-\u001f]/.test(normalized)) {
      input.setAttribute("aria-invalid","true");
      el("progress").textContent="请输入 48 个字符以内的词语或短语。";
      return;
    }
    const url = new URL(location.href);
    url.hash = "";
    url.searchParams.delete("context");
    url.searchParams.set("q", query);
    go(url, true, true);
  }
  el("searchForm").addEventListener("submit", e => {
    e.preventDefault();
    if (!input.value.trim()) { input.focus(); return; }
    search(input.value.trim());
  });
  document.addEventListener("click", e => {
    const a = e.target.closest('a[data-word],a[href="#method"],#backToQuery,.back-to-query');
    if (!a || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(new URL(a.href), true, a.hasAttribute("data-word"));
  });
  // Editing the draft must not navigate, reset the current lookup or discard its chat.
  function updateInput() {
    el("clearQuery").hidden = !input.value;
    if (input.hasAttribute("aria-invalid")) {
      input.removeAttribute("aria-invalid");
      el("progress").textContent="";
    }
  }
  el("clearQuery").addEventListener("click", () => {
    input.value = "";
    updateInput();
    input.focus();
  });
  input.addEventListener("input", updateInput);
  window.addEventListener("popstate", () => go(new URL(location.href), false));
  go(new URL(location.href), false);
})();
