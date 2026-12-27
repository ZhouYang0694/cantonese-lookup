"""Audit the working tree, staged blobs or a Git commit. Never display matching values."""
import argparse
import gzip
import hashlib
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PATTERNS = [
    rb"(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{25,}",
    rb"github_pat_[A-Za-z0-9_]{25,}|gh[pousr]_[A-Za-z0-9]{30,}",
    rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
    rb"/Users/[^/\s]+/(?:Documents|Library|\.config)/",
    rb"(?:DEEPSEEK_API_KEY|QUOTA_SECRET|TRIAL_INVITE|ASSET_UPLOAD_KEY)\s*[:=]\s*[\x22\x27][A-Za-z0-9_-]{20,}",
]
PRIVATE_NAMES = {".env", ".envrc", ".dev.vars", ".netrc", ".openai", ".wrangler", "private", "secrets", "local",
                 "wrangler.toml", "wrangler.jsonc", "node_modules", "__pycache__"}
def git(*args):
    return subprocess.check_output(["git",*args],cwd=ROOT)

def verify(ref=None, worktree=False):
    def read(name):
        if worktree:
            path = ROOT / name
            if path.is_symlink() or not path.resolve().is_relative_to(ROOT):
                raise SystemExit("Unexpected symbolic link in the release tree")
            return path.read_bytes()
        return git("show", f"{ref or ''}:{name}")

    if worktree:
        names = git("ls-files","--cached","--others","--exclude-standard","-z")
    else:
        names = git("ls-tree","-rz","--name-only",ref) if ref else git("ls-files","--cached","-z")
    names = [s.decode() for s in names.split(b"\0") if s]
    if worktree:
        names = [name for name in names if (ROOT / name).exists()]
    if not names: raise SystemExit("No files to audit. Stage the intended release or provide a commit.")
    bad = []
    size = 0
    for name in names:
        parts = Path(name).parts
        if any(p in PRIVATE_NAMES or p.startswith((".env.",".dev.vars.")) for p in parts) or name.endswith((".pem",".p12",".key")):
            bad.append((name,"private path")); continue
        blob = read(name)
        size += len(blob)
        if len(blob) >= 100*1024**2: bad.append((name,"oversize Git blob"))
        raw = gzip.decompress(blob) if blob[:2] == b"\x1f\x8b" else blob
        for num, pattern in enumerate(PATTERNS,1):
            if re.search(pattern,raw): bad.append((name,f"pattern {num}"))
        if name == "docs/index.html" and b'name="dictionary-channel"' in raw: bad.append((name,"private entry point"))
        if name.startswith("docs/") and (b"__Host-yue-trial=" in raw or b"espeak-ng-data/" in raw):
            bad.append((name,"private gateway or development engine"))
    manifest = "docs/assets/parts.json"
    if manifest in names:
        index = json.loads(read(manifest))
        for name, entry in index.items():
            stem = name.removesuffix(".gz")
            pieces = [f"docs/assets/parts/{stem}/{i:03d}.gz" for i in range(1, entry["count"] + 1)]
            if any(path not in names for path in pieces):
                bad.append((name, "missing data part")); continue
            joined = b"".join(gzip.decompress(read(path)) for path in pieces)
            if len(joined) != entry["bytes"] or hashlib.sha256(joined).hexdigest() != entry["sha256"]:
                bad.append((name, "reassembled data does not match its checksum"))
            if any(re.search(pattern, joined) for pattern in PATTERNS):
                bad.append((name, "reassembled content matches a private pattern"))
    if bad:
        for name, reason in bad: print(f"{name} — {reason}")
        raise SystemExit("Release audit failed. No matched values were printed.")
    scope = "worktree files" if worktree else "Git blobs"
    print(f"Audited {len(names)} {scope} ({size / 1024**2:.1f} MiB), including decompressed assets. No matches.")

if __name__ == "__main__":
    cmd=argparse.ArgumentParser(description=__doc__)
    source=cmd.add_mutually_exclusive_group()
    source.add_argument("--ref",help="commit to inspect, defaults to the staging area")
    source.add_argument("--worktree",action="store_true",help="inspect local changes and new files without staging")
    args=cmd.parse_args()
    verify(args.ref, args.worktree)
