  // One compact directory maps spellings and record IDs to independently
  // readable, semantically grouped gzip blocks. Cache only a bounded hot set.
  let directoryJob;
  const blockJobs = new Map();
  const getMandarin = editionIndex(() => indexMandarin(data.hkMandarin));

  async function directory() {
    const raw = await readData("entry-index");
    const manifest = (await partsIndex)["words-hk.gz"];
    if (raw.digest !== manifest.sha256 || raw.entries.length !== data.hkCount)
      throw Error("词条索引与词库版本不同");
    if (raw.sizes.length !== manifest.count || raw.sizes.reduce((a,b)=>a+b,0)!==manifest.bytes)
      throw Error("词条目录不完整");
    const index = new Map(), forms = new Map();
    for (const [id, part, ...names] of raw.entries) {
      const ident = String(id);
      index.set(ident,{part,names});
      for (const word of names) addAlias(forms,word,ident);
    }
    return {index,forms,sizes:raw.sizes,digest:raw.digest};
  }
  function loadBlock(n, sizes, digest) {
    let job = blockJobs.get(n);
    if (job) {
      blockJobs.delete(n); blockJobs.set(n,job);
      return job;
    }
    const file = "parts/words-hk/" + String(n+1).padStart(3,"0") + ".gz?v=" + digest.slice(0,12);
    job = getAsset(file).then(bytes => {
      if (bytes.length !== sizes[n]) throw Error("词库文件不完整");
      // Concatenating the pieces still gives a single full dictionary. Replace
      // the leading comma and restore the closing brace for an individual part.
      const json = new TextDecoder("utf-8", {fatal:true}).decode(bytes);
      return JSON.parse("{" + json.slice(1) + (n===sizes.length-1 ? "" : "}"));
    });
    blockJobs.set(n,job);
    job.catch(() => { if (blockJobs.get(n) === job) blockJobs.delete(n); });
    while (blockJobs.size > 16) blockJobs.delete(blockJobs.keys().next().value);
    return job;
  }
  async function loadDictionary(query, groups, reverse, signal, extra = [], mandarin = []) {
    const used = new Set();
    try {
      if (!directoryJob) directoryJob = directory().catch(e => { directoryJob = null; throw e; });
      const {index, forms, sizes, digest} = await directoryJob;
      const needed = new Set(), records = Object.create(null);
      const loaded = new Map();
      let partial = false;
      function byForm(word) {
        for (const id of forms.get(key(word)) || []) needed.add(id);
      }
      function byName(name) {
        byForm(name);
        for (const hit of reverse?.byAlias.get(key(name)) || []) needed.add(String(hit.id));
      }
      async function hydrate() {
        // Variants can have additional dictionary senses under another spelling.
        for (const id of [...needed]) for (const form of index.get(id)?.names || []) byForm(form);
        const chunks = new Set();
        for (const id of needed) {
          const row=index.get(id);
          if (row && !loaded.has(row.part)) chunks.add(row.part);
        }
        const jobs = chunks.values();
        async function worker() {
          for (const n of jobs) {
            if (signal.aborted) return;
            used.add(n);
            try { loaded.set(n, await loadBlock(n,sizes,digest)); }
            catch { partial = true; }
          }
        }
        await Promise.all(Array.from({length:Math.min(4,chunks.size)},worker));
        if (signal.aborted) return;
        for (const id of needed) {
          const record=loaded.get(index.get(id)?.part)?.[id];
          if (record && String(record.id)===id) records[id]=record;
          else partial=true;
        }
      }
      // Each Mandarin alias gets the same bounded one-hop recall as a direct query.
      const names=[query,...mandarin];
      for (const name of names) byName(name);
      const seeds = [...needed];
      for (const g of [...groups,...names.flatMap(name=>mandarinOnly.get(key(name)) || [])]) {
        for (const name of g.aliases || []) byName(name);
        if (g.words || g.by) for (const [word] of groupWords(g)) byForm(word);
      }
      for (const name of extra) byForm(name);
      await hydrate();
      // Match the one-hop expansion in dictionaryCandidates. No recursive fan-out.
      for (const id of seeds) {
        const item = records[id];
        if (!item) continue;
        for (const word of item.sims || []) byForm(word);
        for (const i of item.defs.keys()) {
          for (const name of reverse?.bySense.get(id+"/"+i) || []) byName(name);
        }
      }
      if (!signal.aborted) await hydrate();
      return {value:indexEntries(records), mode:partial?"partial":"snapshot", parts:used.size};
    } catch {
      // An older cached edition may not yet have the directory. Preserve legacy lookup.
      if (signal.aborted) return {value:null,mode:"error"};
      try {
        const all = await unpackScript("hk-snapshot");
        if (Object.keys(all).length !== data.hkCount) throw Error();
        return {value:indexEntries(all), mode:"full"};
      } catch { return {value:null,mode:"error"}; }
    }
  }
