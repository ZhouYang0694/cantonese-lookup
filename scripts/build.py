"""Build the public Pages entry points, or a separate invitation-only site."""
import argparse
import html
import json
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src"
SITE = ROOT / "docs"


def render(target, internal=False):
    template = (SOURCE / "index.html").read_text(encoding="utf-8")
    marker = '<meta name="dictionary-channel" content="invite">' if internal else ""
    assert template.count("<!--CHANNEL-->") == 1
    (target / "index.html").write_text(template.replace("<!--CHANNEL-->", marker), encoding="utf-8")
    app = (SOURCE / "app.js").read_text(encoding="utf-8")
    for section in ("ranking", "model", "examples", "speech", "chat"):
        slot = "/*__" + section.upper() + "__*/"
        assert app.count(slot) == 1, section
        app = app.replace(slot, (SOURCE / (section + ".js")).read_text(encoding="utf-8"))
    (target / "lookup.js").write_text(app, encoding="utf-8")
    (target / ".nojekyll").touch()


def write_notices():
    notices = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
    rows = [line.strip("|").split("|", 1) for line in notices.splitlines() if line.startswith("|")][2:]
    def links(value):
        safe = html.escape(value.strip()).replace("**", "").replace("`", "")
        def anchor(m):
            label, url = m.groups()
            if url.startswith("docs/licenses/"):
                url = url.removeprefix("docs/licenses/")
            elif url.startswith("docs/assets/"):
                url = "../assets/" + url.removeprefix("docs/assets/")
            return '<a href="' + url + '">' + label + '</a>'
        return re.sub(r"\[([^\]]+)\]\(([^)]+)\)", anchor, safe)
    body = "".join("<section><h2>"+links(name)+"</h2><p>"+links(detail)+"</p></section>" for name,detail in rows)
    page = """<!doctype html><html lang="zh-Hans"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>资料与许可 · Sources and licences</title>
<style>body{max-width:54rem;margin:3rem auto;padding:0 1.25rem;color:#203a35;background:#f5f8f6;font:1rem/1.7 system-ui}a{color:#075c49}h2{font-size:1.15rem;margin-top:1.8rem}p{margin-top:.25rem}</style>
<main><a href="../">← 粤语怎么说</a><h1>资料与许可 · Sources and licences</h1>
<p>Required Notice: Copyright 2026 ZhouYang0694. <a href="application.txt">Original software • PolyForm Noncommercial 1.0.0</a>.</p>"""
    (SITE / "licenses/index.html").write_text(page + body + "</main></html>\n", encoding="utf-8")
    shutil.copy2(ROOT / "LICENSE", SITE / "licenses/application.txt")


def server_prompts():
    # Extract the same instructions the public client actually sends. Node evaluates only our source constants.
    model = (SOURCE / "model.js").read_text(encoding="utf-8")
    names = ["frequencyInstruction", "reviewInstruction", "exampleInstruction", "translationInstruction", "chatInstruction"]
    definitions = [re.search(r"  const " + name + r"=(.*?);\n", model, re.S)[0] for name in names]
    prompts = {task: re.search(r'askModel\("' + task + r'",\s*(.*?),\s*\{query', model, re.S)[1] for task in ("expand","choose","rate")}
    prompts.update(review="reviewInstruction", examples="exampleInstruction", translate="translationInstruction", chat="chatInstruction")
    expression = ",".join(json.dumps(k) + ":(" + v + ")" for k,v in prompts.items())
    program = "\n".join(definitions) + "\nprocess.stdout.write(JSON.stringify({" + expression + "}));"
    return subprocess.check_output(["node","--input-type=commonjs","-"],input=program.encode())


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--internal", action="store_true", help="write an invitation-only build to private/")
    args = cli.parse_args()
    write_notices()
    render(SITE)
    if args.internal:
        package = ROOT / "private"
        target = package / "site"
        shutil.copytree(SITE, target, dirs_exist_ok=True)
        render(target, internal=True)
        shutil.copy2(ROOT / "gateway/worker.mjs", package / "worker.mjs")
        (package / "prompts.json").write_bytes(server_prompts())
        print("Internal assets, gateway, and prompts built in private/.")
    else:
        print("GitHub Pages is ready in docs/.")
