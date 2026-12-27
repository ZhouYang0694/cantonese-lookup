"""Derive a range directory and a ready-to-play example from the checked-in edition."""
import gzip
import hashlib
import io
import json
import re
import subprocess
import wave
from pathlib import Path

from assets import part_path, read_index, read_packed

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "docs"
ASSETS = SITE / "assets"


def lookup_directory():
    """Group whole entries and preserve JSON reconstruction for the original tools."""
    from group_entries import partitions

    manifest = read_index(ASSETS)
    raw = read_packed(ASSETS, "words-hk.gz")
    original = manifest["words-hk.gz"]
    if hashlib.sha256(raw).hexdigest() != original["sha256"]:
        raise ValueError("The dictionary does not match the manifest")
    core = json.loads(read_packed(ASSETS, "core.gz"))
    records = json.loads(raw)
    # Reorder the exact serialized bytes of complete records only.
    offsets = list(re.finditer(rb'"([0-9]+)":(?=\{"id":\1,)', raw))
    chunks = {}
    for i, match in enumerate(offsets):
        end = offsets[i+1].start() - 1 if i+1 < len(offsets) else len(raw)-1
        chunks[match[1].decode()] = raw[match.start():end]
    if chunks.keys() != records.keys() or len(chunks) != core["hkCount"]:
        raise ValueError("The dictionary layout has changed")
    parts = partitions(core, records, {k: len(v)+1 for k, v in chunks.items()})
    blocks, catalog = [], []
    for i, members in enumerate(parts):
        first, last = i == 0, i == len(parts)-1
        value = (b"{" if first else b",") + b",".join(chunks[k] for k in members) + (b"}" if last else b"")
        blocks.append(value)
        for ident in members:
            catalog.append([int(ident), i, *[v["w"] for v in records[ident]["variants"]]])
    joined = b"".join(blocks)
    if len(joined) != len(raw) or json.loads(joined) != records:
        raise ValueError("Repacking changed at least one record")
    # Identical concatenated JSON can still have different part boundaries.
    if joined != raw or original["count"] != len(blocks) or any(
        gzip.decompress(part_path(ASSETS,"words-hk.gz",n).read_bytes()) != block
        for n,block in enumerate(blocks,1)
    ):
        for i, value in enumerate(blocks, 1):
            part_path(ASSETS, "words-hk.gz", i).write_bytes(gzip.compress(value, compresslevel=6, mtime=0))
        for i in range(len(blocks)+1,original["count"]+1):
            part_path(ASSETS, "words-hk.gz", i).unlink(missing_ok=True)
    digest = hashlib.sha256(joined).hexdigest()
    manifest["words-hk.gz"] = dict(count=len(blocks), bytes=len(joined), sha256=digest)
    (ASSETS/"parts.json").write_text(json.dumps(manifest, sort_keys=True, indent=2)+"\n")
    directory = dict(digest=digest, sizes=list(map(len, blocks)), entries=catalog)
    packed = json.dumps(directory, ensure_ascii=False, separators=(",", ":")).encode()
    (ASSETS/"entry-index.gz").write_bytes(gzip.compress(packed, compresslevel=9, mtime=0))
    print(f"Verified and grouped {len(records)} unchanged entries in {len(blocks)} parts.")


def home_clip():
    # Use the same IMA ADPCM decoder and pause as the runtime player.
    sounds = "fan3 gaau4 gaau1 zyu1".split()
    banks = {ch: json.loads(read_packed(ASSETS, f"yue-{ch}.gz")) for ch in {s[0] for s in sounds}}
    clips = [banks[s[0]][s] for s in sounds]
    program = (SITE/"voice-audio.js").read_text() + """
const pcm = joinSpeech(JSON.parse(require("fs").readFileSync(0, "utf8")).map(decodeSyllable), .008);
const out = Buffer.alloc(pcm.length * 2);
for (const [i,v] of pcm.entries()) out.writeInt16LE(v,i*2);
process.stdout.write(out);
"""
    pcm = subprocess.check_output(["node","--input-type=commonjs","-e",program], input=json.dumps(clips).encode())
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 2, 22050, 0, "NONE", "not compressed"))
        out.writeframes(pcm)
    (ASSETS/"fan-gaau-gaau-zyu.wav").write_bytes(buf.getvalue())
    print(f"Built the four-syllable sample ({len(pcm)/44100:.2f}s).")


if __name__ == "__main__":
    lookup_directory()
    home_clip()
