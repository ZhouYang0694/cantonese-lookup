"""Read and write the site's gzip assets, including independently compressed parts."""
import gzip
import hashlib
import json
from pathlib import Path

SINGLE_LIMIT = 1_350_000
PART_LIMIT = 600_000


def read_index(directory):
    path = directory / "parts.json"
    return json.loads(path.read_text()) if path.exists() else {}


def part_path(directory, name, number):
    return directory / "parts" / name.removesuffix(".gz") / f"{number:03d}.gz"


def read_packed(directory, name):
    entry = read_index(directory).get(name)
    if entry is None:
        return gzip.decompress((directory / name).read_bytes())
    return b"".join(gzip.decompress(part_path(directory, name, i).read_bytes())
                    for i in range(1, entry["count"] + 1))


def compressed_parts(raw):
    part = gzip.compress(raw, compresslevel=6, mtime=0)
    if len(part) <= PART_LIMIT:
        yield part
        return
    middle = len(raw) // 2
    yield from compressed_parts(raw[:middle])
    yield from compressed_parts(raw[middle:])


def write_packed(directory, name, raw):
    index = read_index(directory)
    old = index.pop(name, {})
    single = directory / name
    compressed = gzip.compress(raw, compresslevel=6, mtime=0)
    count = 0
    if len(compressed) <= SINGLE_LIMIT:
        single.write_bytes(compressed)
    else:
        part_path(directory, name, 1).parent.mkdir(parents=True, exist_ok=True)
        for count, data in enumerate(compressed_parts(raw), 1):
            part_path(directory, name, count).write_bytes(data)
        index[name] = {"count": count, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
    manifest = directory / "parts.json"
    temporary = manifest.with_suffix(".tmp")
    temporary.write_text(json.dumps(index, indent=2, sort_keys=True) + "\n")
    temporary.replace(manifest)
    if count:
        single.unlink(missing_ok=True)
    for i in range(count + 1, old.get("count", 0) + 1):
        part_path(directory, name, i).unlink(missing_ok=True)
