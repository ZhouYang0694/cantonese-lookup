"use strict";

// GitHub Pages and a plain local static server can handle the transport encoding differently.
async function getAsset(name) {
  const url = new URL("./assets/" + name, location.href);
  const response = await fetch(url, {credentials:"omit", referrerPolicy:"no-referrer"});
  if (!response.ok) throw Error("无法载入资源 " + name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

let partsIndex;
async function assetBytes(name) {
  if (!partsIndex) {
    partsIndex = getAsset("parts.json").then(data => JSON.parse(new TextDecoder().decode(data)));
    partsIndex.catch(() => { partsIndex = undefined; });
  }
  const entry = (await partsIndex)[name];
  if (!entry) return getAsset(name);
  const pieces = new Array(entry.count);
  const folder = name.slice(0, -3);
  let next = 0;
  async function download() {
    while (next < pieces.length) {
      const position = next++;
      const filename = String(position + 1).padStart(3, "0") + ".gz";
      pieces[position] = await getAsset("parts/" + folder + "/" + filename);
    }
  }
  await Promise.all(Array.from({length: Math.min(4, pieces.length)}, download));
  const joined = new Uint8Array(entry.bytes);
  let offset = 0;
  for (const piece of pieces) {
    joined.set(piece, offset);
    offset += piece.length;
  }
  if (offset !== joined.length) throw Error("资源不完整 " + name);
  return joined;
}

const dataRequests = new Map();
function readData(name) {
  if (!dataRequests.has(name)) {
    const job = assetBytes(name + ".gz").then(bytes => JSON.parse(new TextDecoder().decode(bytes)));
    dataRequests.set(name, job);
    job.catch(() => dataRequests.delete(name));
  }
  return dataRequests.get(name);
}
