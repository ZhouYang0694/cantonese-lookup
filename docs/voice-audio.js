const voiceRate = 22050;
const stepSizes = [7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767];
const indexChange = [-1,-1,-1,-1,2,4,6,8];

function audioBytes(encoded) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
  const raw = atob(encoded), bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function decodeSyllable(encoded) {
  const data = audioBytes(encoded), pcm = new Int16Array(data.length * 2);
  let value = 0, index = 0;
  for (let i = 0; i < pcm.length; i++) {
    const code = i % 2 ? data[i >> 1] & 15 : data[i >> 1] >> 4;
    const step = stepSizes[index];
    const delta = (step >> 3) + (code & 1 ? step >> 2 : 0) + (code & 2 ? step >> 1 : 0) + (code & 4 ? step : 0);
    value = Math.max(-32768, Math.min(32767, value + (code & 8 ? -delta : delta)));
    index = Math.max(0, Math.min(88, index + indexChange[code & 7]));
    pcm[i] = value;
  }
  return pcm;
}

function joinSpeech(chunks, gapSeconds) {
  if (chunks.length === 1) return chunks[0];
  const gap = Math.round(voiceRate * gapSeconds);
  const pcm = new Int16Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0) + gap * (chunks.length - 1));
  let offset = 0;
  for (const chunk of chunks) { pcm.set(chunk, offset); offset += chunk.length + gap; }
  return pcm;
}


function englishIds(ipa, config) {
  const symbols = config.phoneme_id_map;
  const clusters = config.vowel_clusters.map(pair => pair.join(""));
  const text = ipa.normalize("NFD");
  const ids = [...symbols["^"], ...symbols["_"]];
  for (let i = 0; i < text.length;) {
    const phone = clusters.find(c => text.startsWith(c, i)) || String.fromCodePoint(text.codePointAt(i));
    if (!symbols[phone]) throw Error("当前英音模型缺少音素 " + phone);
    ids.push(...symbols[phone], ...symbols["_"]);
    i += phone.length;
  }
  return [...ids, ...symbols["$"]];
}

async function speakEnglish(model, ipa) {
  const {session, config} = model;
  const ids = englishIds(ipa, config);
  const {noise_scale, length_scale, noise_w} = config.inference;
  const intTensor = (values, shape) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), shape);
  const result = await session.run({
    input:intTensor(ids, [1, ids.length]), input_lengths:intTensor([ids.length], [1]),
    scales:new ort.Tensor("float32", [noise_scale, length_scale, noise_w], [3]),
  });
  const output = result[session.outputNames[0]];
  try { return levelEnglish(output.data); }
  finally { output.dispose(); }
}

function levelEnglish(floats) {
  const hop = Math.round(voiceRate * .012), levels = [];
  let peak = 0, highestLevel = 0;
  for (let i = 0; i < floats.length; i += hop) {
    let energy = 0;
    const end = Math.min(i + hop, floats.length);
    for (let j = i; j < end; j++) {
      const value = floats[j];
      peak = Math.max(peak, Math.abs(value)); energy += value * value;
    }
    const rms = Math.sqrt(energy / (end - i));
    levels.push(rms); highestLevel = Math.max(highestLevel, rms);
  }
  if (!Number.isFinite(peak) || highestLevel <= .001) throw Error("没有可听的英音");
  const threshold = Math.max(.001, highestLevel * .027);
  const voiced = levels.filter(v => v > threshold).sort((a, b) => a - b);
  const scale = Math.min(4, .18 / voiced[Math.floor(voiced.length * .75)], .91 / peak) * 32767;
  // Leave space around quiet consonants and retain the speaker's internal rhythm.
  const start = Math.max(0, (levels.findIndex(v => v > threshold) - 2) * hop);
  let stop = levels.length - 1;
  while (stop > 0 && levels[stop] <= threshold) stop--;
  const samples = Int16Array.from(floats.subarray(start, (stop + 4) * hop), v => Math.round(v * scale));
  const edge = Math.min(Math.round(voiceRate * .003), Math.floor(samples.length / 2));
  for (let i = 0; i < edge; i++) {
    const weight = i / edge;
    samples[i] *= weight; samples[samples.length - 1 - i] *= weight;
  }
  return samples;
}

