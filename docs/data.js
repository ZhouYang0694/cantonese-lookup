"use strict";

// GitHub Pages and a plain local static server can handle the transport encoding differently.
async function assetBytes(name) {
  const url = new URL("./assets/" + name, location.href);
  const response = await fetch(url, {credentials:"omit", referrerPolicy:"no-referrer"});
  if (!response.ok) throw Error("无法载入资源 " + name);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 31 || bytes[1] !== 139) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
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
