"""Offline browser acceptance. Requires Node 24 and Playwright for Python."""
import contextlib
import importlib.util
import tempfile
import time
from urllib.parse import unquote
import os
import socket
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


@contextlib.contextmanager
def preview():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = subprocess.Popen(["node", "scripts/preview.mjs", "--demo"], cwd=ROOT,
                              env={**os.environ, "PORT": str(port)}, stdout=subprocess.PIPE, text=True)
    try:
        url = f"http://127.0.0.1:{port}/"
        assert server.stdout.readline().startswith(url)
        yield url
    finally:
        server.terminate()
        server.wait(timeout=5)


def run(browser, url):
    errors, assets, tasks, external, deferred = [], [], [], [], []
    page = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="no-preference")
    page.set_default_timeout(9000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    flags = {"delay": False, "offline": False, "breakCore": False}

    def respond(route):
        request = route.request
        if request.url.startswith(url):
            rel = request.url[len(url):].split("?")[0]
            assets.append(rel)
            if flags["breakCore"] and rel.startswith("assets/parts/core/"):
                return route.abort()
            if rel.startswith("api/") and rel != "api/quota":
                tasks.append(rel)
                assert not request.headers.get("authorization")
            return route.continue_()
        external.append(request.url)
        assert request.url.startswith(("https://en.wiktionary.org/", "https://api.tatoeba.org/"))
        if flags["offline"]:
            return route.abort()
        if flags["delay"] and "wiktionary" in request.url and "Module" in request.url:
            deferred.append(route)
            return
        body = {"query":{"pages":[]}} if "wiktionary" in request.url else {"data":[]}
        route.fulfill(json=body, headers={"Access-Control-Allow-Origin":"*"})

    page.route("**/*", respond)
    css = page.locator

    def lookup(query):
        css("#query").fill(query)
        css("#query").press("Enter")
        expect(css(".heading h2")).to_have_text(query)
        expect(css("#enhance")).to_be_enabled()

    def fits():
        widths = page.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        assert widths[0] <= widths[1], (page.url, widths)

    def wait_until(condition):
        # Poll through the browser driver without requiring unsafe-eval in the page.
        start = time.monotonic()
        while not page.evaluate(condition):
            assert time.monotonic() - start < 8, condition
            page.wait_for_timeout(35)

    def check_slider():
        wait_until("""()=>{
          const a=document.querySelector('nav a[aria-current]').getBoundingClientRect();
          const b=document.querySelector('.glass-slider').getBoundingClientRect();
          return Math.abs(a.left-b.left)<1.1 && Math.abs(a.width-b.width)<1.1;
        }""")

    page.goto(url)
    expect(css("#previewNote")).to_be_visible()
    assert not tasks and not external
    assert not any(a.startswith("assets/parts/") for a in assets)
    expect(css("#homeWord")).to_have_text("瞓覺覺豬")
    expect(css("#homeSound")).to_have_text("fan3 gaau4 gaau1 zyu1")
    css("#homePlay").click()
    wait_until("document.querySelector('#homeAudio').currentTime>0.04")
    expect(css("#homePlay")).to_have_attribute("aria-pressed","true")
    css("#homePlay").click()
    expect(css("#homePlay")).to_have_attribute("aria-pressed","false")
    assert not tasks
    print("Home · no dictionary download on open, local audio advances and stops", flush=True)

    check_slider()
    css("#methodTab").click()
    check_slider()
    for route in ["dictionary","wordnet","regional","rank","pronounce","model","normalize"]:
        css(f'[data-step="{route}"]').click()
        expect(css("#"+route)).to_be_visible()
        expect(css("#stepDetails section:visible")).to_have_count(1)
    css("#lookupTab").click()
    check_slider()
    flags["delay"] = True
    lookup("充电宝")
    expect(css(".primary h3")).to_have_text("尿袋")
    assert deferred, "The dictionary must render without waiting for the online region table"
    blocks = sum(a.startswith("assets/parts/words-hk/") for a in assets)
    assert 0 < blocks < 5, blocks
    expect(css(".compact")).to_have_count(2)
    expect(css(".compact .card")).to_have_count(0)
    assert not tasks
    flags["delay"] = False
    for pending in deferred:
        pending.fulfill(json={"query":{"pages":[]}},headers={"Access-Control-Allow-Origin":"*"})
    deferred.clear()
    css("#toggleTrace").click()
    expect(css("#steps li")).to_have_count(5)
    expect(css("#steps [data-state=pending]")).to_have_count(0)
    css("#toggleTrace").click()
    css(".primary .play").first.click()
    expect(css(".primary .play").first).to_have_attribute("data-audio-method","hk-recordings")
    source = css(".primary .mark-words .tip-trigger").first
    source.click()
    expect(source).to_have_attribute("aria-expanded","true")
    page.keyboard.press("Escape")
    expect(source).to_have_attribute("aria-expanded","false")
    print("Lookup · first result before network, lazy details, sources, recorded syllables", flush=True)

    css("#enhance").click()
    expect(css("#enhanceLabel")).to_have_text("已辨析")
    expect(css(".primary .translation").first).to_contain_text("充电宝")
    assert tasks == ["api/analyze"]
    expect(css("#quotaLookup")).to_have_text("9 / 10")
    css("#question").fill("怎么说得更自然？")
    css("#askButton").click()
    expect(css(".chat-assistant")).to_have_count(1)
    expect(css("#chatQuota")).to_contain_text("4 次")
    other = css(".compact").first
    other.locator("summary").first.click()
    expect(other.locator(".card h3")).to_have_text("充電寶")
    other.locator(".example-actions button").first.click()
    expect(other.locator(".example .translation").first).to_contain_text("充电宝")
    assert tasks == ["api/analyze","api/chat","api/example"]
    expect(css("#quotaLookup")).to_have_text("8 / 10")
    css("#methodTab").click()
    page.go_back()
    expect(css(".chat-assistant")).to_have_count(1)
    expect(other.locator(".card h3")).to_be_visible()
    other.locator("summary").first.click()
    expect(other.locator(".card")).to_be_hidden()
    css("#aiSummary").click()
    expect(css(".settings-panel")).to_be_visible()
    expect(css("#quotaChat")).to_have_text("4 / 5")
    page.keyboard.press("Escape")
    expect(css(".settings-panel")).to_be_hidden()
    lookup("看电影")
    expect(css(".primary h3")).to_have_text("睇戲")
    lookup("充电宝")
    css("#enhance").click()
    expect(css("#enhanceLabel")).to_have_text("已辨析")
    assert tasks == ["api/analyze","api/chat","api/example"], "A cached analysis must not debit again"
    print("AI · one action per click, cached result, follow-up, translation, preserved view", flush=True)

    # A delayed network match can enrich the current result only when its
    # open source is closed. It must not interrupt the reader or drop AI data.
    flags["delay"] = True
    page.reload()
    expect(css(".primary h3")).to_have_text("尿袋")
    assert deferred
    css("#enhance").click()
    expect(css("#enhanceLabel")).to_have_text("已辨析")
    source.click()
    flags["delay"] = False
    for req in deferred:
        assert "充電寶" in unquote(req.request.url)
        region = {"title":"Module:dialect synonyms/zh/充電寶","revisions":[{"revid":123,
                  "slots":{"main":{"content":'["Hong Kong"] = {"尿袋"}'}}}]}
        req.fulfill(json={"query":{"pages":[region]}},headers={"Access-Control-Allow-Origin":"*"})
    deferred.clear()
    expect(css("#steps")).to_contain_text("1 组地区对应")
    expect(source).to_have_attribute("aria-expanded","true")
    page.keyboard.press("Escape")
    expect(css(".primary .region").first).to_contain_text("香港")
    expect(css(".primary .translation").first).to_contain_text("充电宝")
    expect(css("#enhanceLabel")).to_have_text("已辨析")
    assert len(tasks)==4
    print("Concurrent enrichment · regional evidence, open sources and AI result preserved",flush=True)

    flags["offline"] = True
    lookup("看")
    expect(css("#contexts")).to_contain_text("看电影")
    expect(css(".primary h3")).to_have_text("睇")
    css("#contexts a").first.click()
    expect(css(".primary h3")).to_have_text("睇戲")
    page.go_back()
    expect(css(".heading h2")).to_have_text("看")
    page.go_forward()
    expect(css(".primary h3")).to_have_text("睇戲")
    lookup("做 gym")
    expect(css(".primary h3")).to_have_text("做gym")
    mixed=css(".primary .reference-reading .play").first
    mixed.click()
    expect(mixed).to_have_attribute("data-audio-method","hk-recordings gb-neural",timeout=35000)
    lookup("一take過")
    expect(css(".primary h3")).to_have_text("一 take 過")
    print("Mixed input · spacing, Cantonese syllables and British speech synthesis passed", flush=True)
    for term in ["训觉觉猪","瞓覺覺豬"]:
        lookup(term)
        expect(css(".primary h3")).to_have_text("瞓覺覺豬")
        expect(css(".primary .reading code").first).to_have_text("fan3 gaau4 gaau1 zyu1")
    page.evaluate("""()=>{for(const term of ['休息','看','睡觉','充电宝']){
        document.getElementById('query').value=term;
        document.getElementById('searchForm').requestSubmit();
    }}""")
    expect(css(".primary h3")).to_have_text("尿袋")
    page.reload()
    expect(css(".primary h3")).to_have_text("尿袋")
    assert len(tasks)==4
    css("#query").fill("<invalid>")
    css("#searchForm .submit").click()
    expect(css("#progress")).to_contain_text("48")
    css("#clearQuery").click()
    expect(css("#homeEntry")).to_be_visible()
    print("Navigation · ambiguity, external outage, aliases, reload, forward/back, rapid switching", flush=True)

    for width in [320,360,375,390,430,560,700,701,760,761,960,1440]:
        page.set_viewport_size({"width":width,"height":846})
        fits()
        css("#aiSummary").click()
        fits()
        page.keyboard.press("Escape")
        css("#methodTab").click()
        fits()
        css("#lookupTab").click()
        lookup("充电宝")
        fits()
        css("#toggleTrace").click()
        fits()
        css("#clearQuery").click()
        css("#toggleTheme").click()
        fits()
    page.emulate_media(reduced_motion="reduce")
    css("#methodTab").click()
    check_slider()
    assert css(".glass-slider").evaluate("el => getComputedStyle(el).transitionDuration")=="0s"
    print("Layout · 12 viewport widths, light/dark, reduced motion, aligned slider", flush=True)
    flags["breakCore"]=True
    page.goto(url+"?q=休息")
    expect(css("#progress")).to_contain_text("词库暂不可用")
    flags["breakCore"]=False
    lookup("休息")
    expect(css(".primary h3")).to_be_visible()
    assert not errors, errors
    print("Recovery · index reload succeeded, no uncaught errors",flush=True)


def samples(browser,url):
    page=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    page.set_default_timeout(6500)
    page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    page.goto(url)
    for term,example in [("睡觉","夜深了"),("看电影","电影院"),("休息","歇一会儿"),("充电宝","充电宝")]:
        page.locator("#suggestions a",has_text=term).tap()
        expect(page.locator("#enhance")).to_be_enabled()
        page.locator("#enhance").tap()
        expect(page.locator("#enhanceLabel")).to_have_text("已辨析")
        expect(page.locator(".primary .translation").first).to_contain_text(example)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".primary mark.short-term").evaluate_all(
            "marks=>marks.every(m=>m.getClientRects().length<=1)")
    expect(page.locator("#quotaLookup")).to_have_text("6 / 10")
    page.locator("#showCredits").tap()
    expect(page.locator("#credits")).to_be_visible()
    page.goto(url+"licenses/")
    for link in page.locator('a[href]:not([href^="http"])').evaluate_all("els=>els.map(a=>a.href)"):
        assert link.startswith(url) and page.request.head(link).ok,link
    page.close()
    print("Mobile · all four example searches, source translations and local licence links passed", flush=True)


def published(browser, url):
    """Simulate a Pages subfolder and a separate API origin without leaving localhost."""
    spec=importlib.util.spec_from_file_location("build",ROOT/"scripts/build.py")
    build=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(build)
    origin="https://lookup-api.example.test"
    prefix=url+"cantonese-lookup/"
    with tempfile.TemporaryDirectory() as directory:
        target=Path(directory)
        def entry(**opts):
            build.render(target,**opts)
            return (target/"index.html").read_text()
        html={"static":entry(), "pages":entry(api_origin=build.origin(origin)), "invite":entry(internal=True)}
        assert "dictionary-channel" in html["invite"] and origin not in html["invite"]
        assert "dictionary-api" not in html["static"] and "dictionary-channel" not in html["static"]
        assert "dictionary-channel" not in html["pages"] and html["pages"].count(origin)==2
        assert (target/"lookup.js").read_bytes()==(ROOT/"docs/lookup.js").read_bytes()
    page=browser.new_page(viewport={"width":1120,"height":850})
    page.set_default_timeout(8500)
    tasks,errors=[],[]
    page.on("pageerror",lambda error: errors.append(str(error)))
    def route(r):
        req=r.request
        if req.url.split("?")[0]==prefix:
            return r.fulfill(content_type="text/html; charset=utf-8",body=html[mode])
        if req.url.startswith(prefix):
            return r.continue_(url=url+req.url[len(prefix):])
        if req.url.startswith(origin+"/api/"):
            assert mode=="pages"
            assert req.headers.get("origin")==url.rstrip("/")
            assert "authorization" not in req.headers
            if req.method=="OPTIONS":
                return r.fulfill(status=204,headers={"Access-Control-Allow-Origin":url.rstrip("/"),
                     "Access-Control-Allow-Headers":"content-type, x-yue-visitor","Access-Control-Allow-Methods":"POST"})
            tasks.append(req.url[len(origin):])
            result=page.request.post(url+req.url[len(origin)+1:],data=req.post_data,
                headers={k:req.headers[k] for k in ("origin","content-type","x-yue-visitor")})
            body=result.json()
            assert result.ok,body
            body["quota"]["preview"]=False
            return r.fulfill(json=body,headers={"Access-Control-Allow-Origin":url.rstrip("/")})
        if req.url.startswith(url):
            assert not req.url.startswith(url+"api/"), req.url
            return r.continue_()
        assert req.url.startswith(("https://en.wiktionary.org/","https://api.tatoeba.org/")), req.url
        return r.fulfill(json={"query":{"pages":[]}} if "wiktionary" in req.url else {"data":[]},
                         headers={"Access-Control-Allow-Origin":"*"})
    page.route("**/*",route)
    for mode in ("static","pages"):
        page.goto(prefix+"?q=充电宝")
        expect(page.locator(".primary h3")).to_have_text("尿袋")
        expect(page.locator("#previewNote")).to_be_hidden()
        if mode=="static":
            for ident in ["aiSettings","enhance","chat"]:
                expect(page.locator("#"+ident)).to_be_hidden()
            assert not tasks
        else:
            expect(page.locator("#chatQuota")).to_contain_text("5 次")
            assert tasks==["/api/quota"]
            if os.environ.get("SCREENSHOT"):
                page.evaluate("document.fonts.ready")
                expect(page.locator("#toggleTrace")).to_have_text("检索过程")
                page.screenshot(path=os.environ["SCREENSHOT"], full_page=True, animations="disabled")
            page.locator("#enhance").click()
            expect(page.locator("#enhanceLabel")).to_have_text("已辨析")
            expect(page.locator("#quotaLookup")).to_have_text("9 / 10")
            assert tasks==["/api/quota","/api/analyze"]
    assert not errors,errors
    page.close()
    print("Publication · static fallback, subfolder assets and cross-origin gateway passed",flush=True)


if __name__ == "__main__":
    with preview() as url, sync_playwright() as playwright:
        browser = getattr(playwright, os.environ.get("BROWSER","chromium")).launch()
        try:
            with preview() as demo:
                samples(browser, demo)
            published(browser, url)
            run(browser, url)
        finally:
            browser.close()
