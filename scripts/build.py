"""Build the public Pages entry points, or a separate invitation-only site."""
import argparse
import html
import array
import sys
import wave
import re
import shutil
from urllib.parse import urlsplit
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src"
SITE = ROOT / "docs"


def origin(value):
    # Only a bare HTTPS origin can be interpolated in CSP and markup.
    if not re.fullmatch(r"https://[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::[0-9]{1,5})?", value):
        raise argparse.ArgumentTypeError("Expected a bare https:// host without path, credentials or trailing slash")
    try:
        parsed=urlsplit(value)
        if not parsed.hostname or parsed.port == 0 or ".." in parsed.hostname:
            raise ValueError()
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Invalid API host or port") from exc
    return value


def waveform(count=47):
    with wave.open(str(SITE / "assets/fan-gaau-gaau-zyu.wav"), "rb") as audio:
        samples = array.array("h", audio.readframes(audio.getnframes()))
        if sys.byteorder != "little":
            samples.byteswap()
    levels = []
    for i in range(count):
        span = samples[len(samples)*i//count:len(samples)*(i+1)//count]
        levels.append((sum(s*s for s in span)/len(span))**0.32)
    heights = [max(3, round(47*level/max(levels))) for level in levels]
    bars = "".join(f'<rect x="{4*i+1}" y="{(52-h)/2}" width="2" height="{h}" rx="1"/>' for i,h in enumerate(heights))
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {4*count} 52" preserveAspectRatio="none">' + bars + '</svg>\n'


def render(target, internal=False, api_origin=""):
    template = (SOURCE / "index.html").read_text(encoding="utf-8")
    marker = '<meta name="dictionary-channel" content="invite">' if internal else ""
    if api_origin:
        marker = '<meta name="dictionary-api" content="' + api_origin + '">'
    template = template.replace("{{CONNECT}}", " " + api_origin if api_origin else "")
    template = template.replace("<!--METHOD-->", (SOURCE / "method.html").read_text())
    assert template.count("<!--CHANNEL-->") == 1
    (target / "index.html").write_text(template.replace("<!--CHANNEL-->", marker), encoding="utf-8")
    app = (SOURCE / "app.js").read_text(encoding="utf-8")
    for section in ("ranking", "model", "examples", "speech", "chat", "lexicon", "intent", "search"):
        slot = "/*__" + section.upper() + "__*/"
        assert app.count(slot) == 1, section
        app = app.replace(slot, (SOURCE / (section + ".js")).read_text(encoding="utf-8"))
    (target / "lookup.js").write_text(app, encoding="utf-8")
    (target / ".nojekyll").touch()


def write_notices(target):
    notices = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    rows = [line.strip("|").split("|", 1) for line in notices.splitlines() if line.startswith("|")][2:]
    def links(value):
        safe = html.escape(value.strip()).replace("**", "").replace("`", "")
        def anchor(m):
            label, url = m.groups()
            if url.startswith("docs/licenses/"):
                url = url.removeprefix("docs/licenses/")
            elif url.startswith(("docs/assets/", "docs/fonts/")):
                url = "../" + url.removeprefix("docs/")
            return '<a href="' + url + '">' + label + '</a>'
        return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", anchor, safe)
    body = "".join("<section><h2>"+links(name)+"</h2><p>"+links(detail)+"</p></section>" for name,detail in rows)
    page = """<!doctype html><html lang="zh-Hans"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>资料与许可 · Sources and licences</title>
<link rel="stylesheet" href="../glass.css"><link rel="stylesheet" href="../style.css">
<script src="../theme.js"></script><main class="shell licenses"><a href="../">← 粤语怎么说</a><h1>资料与许可 · Sources and licences</h1>
<p>Required Notice: Copyright 2026 ZhouYang0694. <a href="application.txt">Original software • PolyForm Noncommercial 1.0.0</a>.</p>"""
    (target / "licenses/index.html").write_text(page + body + "</main></html>\n", encoding="utf-8")
    shutil.copy2(ROOT / "LICENSE", target / "licenses/application.txt")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--internal", action="store_true", help="write an invitation-only build to private/")
    cli.add_argument("--api-origin", type=origin, help="public quota gateway HTTPS origin")
    args = cli.parse_args()
    if args.internal and args.api_origin:
        cli.error("An invitation build cannot point at a public gateway")
    target = SITE
    if args.internal:
        package = ROOT / "private"
        target = package / "site"
        shutil.copytree(SITE, target, dirs_exist_ok=True)
    (target / "assets/wave.svg").write_text(waveform())
    (target / "assets/wave-small.svg").write_text(waveform(21))
    write_notices(target)
    render(target, internal=args.internal, api_origin=args.api_origin or "")
    if args.internal:
        shutil.copy2(ROOT / "gateway/worker.mjs", package / "worker.mjs")
        shutil.copy2(ROOT / "gateway/service.mjs", package / "service.mjs")
        print("Internal assets and gateway built in private/.")
    else:
        print("GitHub Pages is ready in docs/.")
