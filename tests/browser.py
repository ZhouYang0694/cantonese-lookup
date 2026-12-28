"""Offline browser acceptance. Requires Node 24 and Playwright for Python."""
import contextlib
import importlib.util
import json
import re
import tempfile
import time
from urllib.parse import unquote
import os
import socket
import subprocess
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ["充电宝", "看", "红萝卜"]
STEPS = ["双语扩展", "多源检索", "合并去重", "语境辨析", "读音与例句", "生成词卡"]


def check_audio_center(button):
    offset = button.evaluate("""b => {
        const icon = b.querySelector(".speaker-icon").getBoundingClientRect();
        const circle = b.getBoundingClientRect();
        if (!icon.width || !icon.height) return null;
        return [(icon.left + icon.right - circle.left - circle.right) / 2,
                (icon.top + icon.bottom - circle.top - circle.bottom) / 2];
    }""")
    assert offset and max(map(abs, offset)) < 0.1, f"Audio icon off center by {offset}px"


@contextlib.contextmanager
def preview():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    server = subprocess.Popen(["node", "scripts/preview.mjs", "--fixtures"], cwd=ROOT,
                              env={**os.environ, "PORT": str(port)}, stdout=subprocess.PIPE, text=True)
    try:
        url = f"http://127.0.0.1:{port}/"
        assert server.stdout.readline().strip() == url + " Synthetic test fixtures"
        yield url
    finally:
        server.terminate()
        server.wait(timeout=5)


def glass_feedback(browser, url):
    """Measure motion and sampled content, not just the presence of a lens node."""
    page = browser.new_page(viewport={"width":1280,"height":460}, reduced_motion="no-preference")
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    page.goto(url)
    page.evaluate("document.fonts.ready")
    search = page.locator("#searchForm .section-search")
    gloss = search.locator(".nav-gloss")
    brand = page.locator(".brand")
    canvas = brand.locator("canvas")
    expect(page.locator(".tools > .nav-lens canvas")).to_have_count(1)
    expect(page.locator(".section-search canvas,.settings-panel canvas,.pointer-orbit")).to_have_count(0)
    expect(page.locator("#query")).to_have_css("font-size", "16px")
    expect(search).to_have_css("height", "52px")

    def pixels():
        return canvas.evaluate("""c => {
          if(!c.width || !c.height) return null;
          const data = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
          return data.reduce((sum,value)=>sum+value,0);
        }""")

    def wait_for_rim(previous=0):
        for _ in range(80):
            current = pixels()
            if current and current != previous:
                return current
            page.wait_for_timeout(30)
        raise AssertionError("Header lens did not paint new pixels")

    for theme in ["light", "dark"]:
        page.emulate_media(color_scheme=theme)
        if page.locator("html").get_attribute("data-theme") != theme:
            page.locator("#toggleTheme").click()
        page.mouse.move(1, 1)
        page.evaluate("document.activeElement.blur()")
        expect(gloss).to_have_css("opacity", "0")
        rim = search.evaluate("el=>getComputedStyle(el).getPropertyValue('--nav-rim')")
        search.hover(position={"x":85,"y":20})
        expect(gloss).to_have_css("opacity", "1")
        light = gloss.evaluate("e=>getComputedStyle(e).backgroundImage")
        search.hover(position={"x":300,"y":20})
        assert gloss.evaluate("e=>getComputedStyle(e).backgroundImage") != light
        assert search.evaluate("el=>getComputedStyle(el).getPropertyValue('--nav-rim')") == rim
        expect(page.locator(".pointer-wave")).to_have_count(0)
        search.click(position={"x":25,"y":22})
        expect(page.locator("#query")).to_be_focused()
        assert search.evaluate("el=>getComputedStyle(el).getPropertyValue('--nav-rim')") != rim
        wave = page.locator(".pointer-wave")
        expect(wave).to_have_count(1)
        expect(wave).to_have_css("pointer-events","none")
        expect(wave).to_have_count(0)
        # The same screen position must sample different pixels as the heading moves underneath.
        before = wait_for_rim()
        top = brand.bounding_box()["y"]
        page.evaluate("scrollBy(0,document.querySelector('h1').getBoundingClientRect().top-17)")
        wait_for_rim(before)
        assert brand.bounding_box()["y"] == top
        assert page.evaluate("document.elementFromPoint(innerWidth/2,40).closest('.masthead')===null")
        page.locator("#aiSummary").click()
        expect(page.locator("#refreshQuota")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator("#aiSummary")).to_be_focused()
        page.evaluate("scrollTo(0,0)")
        expect(page.locator(".pointer-orbit")).to_have_count(0)
        wait_for_rim()
    page.emulate_media(reduced_motion="reduce")
    search.hover()
    search.click()
    expect(page.locator(".pointer-wave")).to_have_count(0)
    assert gloss.evaluate("e=>getComputedStyle(e).backgroundImage") == "none"
    page.emulate_media(forced_colors="active")
    expect(brand.locator(".nav-lens")).to_be_hidden()
    expect(page.locator("#query")).to_be_editable()
    page.close()
    print("Glass · hover, focus, click ripple, scroll refraction, themes and accessible fallbacks", flush=True)


def run(browser, url):
    errors, assets, tasks, external, deferred = [], [], [], [], []
    page = browser.new_page(viewport={"width": 1280, "height": 900}, reduced_motion="no-preference")
    page.set_default_timeout(9000)
    page.on("pageerror", lambda error: errors.append(str(error)))
    # Observe the same sanitised, in-memory result the walkthrough receives.
    page.add_init_script("""addEventListener('lookuptrace',e=>{window.lookupResult=e.detail;});""")
    flags = {"delay": False, "offline": False, "breakCore": False}

    materials=[]
    pending_model=[]
    def respond(route):
        request = route.request
        if request.url.startswith(url):
            rel = request.url[len(url):].split("?")[0]
            assets.append(rel)
            if flags["breakCore"] and rel.startswith("assets/parts/core/"):
                return route.abort()
            if rel.startswith("api/") and rel != "api/quota":
                tasks.append(rel)
                materials.append(request.post_data_json["material"])
                assert not request.headers.get("authorization")
                if flags.get("holdModel") and rel in ("api/expand","api/analyze"):
                    pending_model.append(route)
                    return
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
        expect(css(".lookup-status")).to_be_visible()

    def fits():
        widths = page.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        assert widths[0] <= widths[1], (page.url, widths)

    def wait_until(condition):
        # Poll through the browser driver without requiring unsafe-eval in the page.
        start = time.monotonic()
        while not page.evaluate(condition):
            assert time.monotonic() - start < 8, condition
            page.wait_for_timeout(35)

    examples = css("#methodExamples button[data-sample]")
    stages = css("#methodSteps button[data-step]")
    words = css("#methodWords button")
    format_toggle = css("#methodFormat")

    def check_glass(selector):
        # A shared surface owns one non-interactive lens, including after a rerender.
        assert css(selector).evaluate_all("""items=>items.length>0 && items.every(el=>{
          const lenses=el.querySelectorAll(':scope > .nav-lens[aria-hidden="true"] > .nav-gloss');
          const style=getComputedStyle(el);
          return el.classList.contains('glass-surface') && lenses.length===1 &&
            getComputedStyle(lenses[0]).pointerEvents==='none' && style.boxShadow!=='none' &&
            (style.backdropFilter || style.webkitBackdropFilter).includes('blur(');
        })"""),selector

    def check_method(current=False):
        # A standalone link keeps the query intact, including any context.
        before = list(tasks)
        entry = css("#lookupPage .lookup-heading #methodLink")
        expect(entry).to_have_accessible_name("查询原理")
        expect(entry).to_contain_text("↗")
        assert entry.evaluate("""link=>{
          const title=link.previousElementSibling;
          const zh=title.firstElementChild.getBoundingClientRect(),en=title.lastElementChild.getBoundingClientRect();
          const a=link.getBoundingClientRect(), box=title.getBoundingClientRect();
          const search=document.querySelector('#searchForm .section-search').getBoundingClientRect();
          // The link stays at its original height and bottom while the bilingual title centers.
          const aligned=en.top>=zh.bottom ? Math.abs(en.left-zh.left)<1 :
            Math.abs((en.top+en.bottom)-(zh.top+zh.bottom))<1;
          return aligned && a.left>Math.max(zh.right,en.right) && Math.abs(a.bottom-box.bottom)<1 &&
            Math.abs(a.height-21)<1 && Math.abs(a.right-search.right)<1;
        }""")
        entry.hover()
        assert entry.evaluate("""link=>{
          const line=getComputedStyle(link,"::after");
          return getComputedStyle(link).textDecorationLine==="none" &&
            line.borderBottomStyle==="solid" && parseFloat(line.borderBottomWidth)>0 &&
            Math.abs(parseFloat(line.width)-link.getBoundingClientRect().width)<1;
        }""")
        entry.click()
        expect(css("#methodPage")).to_be_visible()
        expect(css("#lookupPage")).to_be_hidden()
        expect(css("#methodLink")).to_be_hidden()
        expect(css("#backToQuery")).to_be_visible()
        expect(examples).to_have_text(SAMPLES)
        expect(css("#methodPage a[data-word]")).to_have_count(1)
        expect(stages).to_have_count(len(STEPS))
        expect(css("#methodPlayer,#methodSpeed,#methodProgress,.method-bridge")).to_have_count(0)
        expect(stages).to_contain_text(STEPS)
        check_glass("#methodExamples,#methodSteps button,#methodFormat,#methodWords button")
        expect(words.first).to_have_css("font-size", "14px")
        expect(css("#methodLog > *")).to_have_count(2)
        assert "保留原词" not in css("#methodPage").inner_text()
        for topic in ["DeepSeek","维基词典","Tatoeba"]:
            expect(css("#methodPage .method-note")).to_contain_text(topic)
        expect(css("#methodMode")).to_have_text("本次查询" if current else "查询示例")
        if current:
            expect(css("#methodCurrent")).to_have_attribute("aria-pressed","true")
            expect(css("#methodTry")).to_be_hidden()
        else:
            expect(css("#methodCurrent")).to_be_hidden()
            expect(examples.first).to_have_attribute("aria-pressed","true")
            expect(css("#methodTry")).to_be_visible()
        assert tasks == before

    def check_slider():
        wait_until("""()=>{
          const box=document.querySelector("#methodExamples");
          const slider=box.querySelector(".glass-slider").getBoundingClientRect();
          const selected=box.querySelector('[aria-pressed="true"]').getBoundingClientRect();
          return selected.width>0 && Math.abs(slider.left-selected.left)<1.1 &&
            Math.abs(slider.width-selected.width)<1.1;
        }""")

    def check_log():
        # A fixed-height INPUT could pass a box gap check despite a large
        # empty area after the text. Measure the last row as well.
        gaps = css("#methodLog").evaluate("""el=>{
          const input=el.querySelector(".method-input");
          const last=input.querySelector("pre") || [...input.querySelectorAll("dd")].at(-1);
          const a=input.getBoundingClientRect(), c=el.querySelector(".method-output").getBoundingClientRect();
          return [c.top-a.bottom,last?a.bottom-last.getBoundingClientRect().bottom:0];
        }""")
        assert 12<=gaps[0]<=21 and gaps[1]<=12, (gaps,css("#methodLog").inner_text())
        fits()

    def exercise_method():
        recorded = json.loads((ROOT/"docs/assets/method-samples.json").read_text())
        cards = {d["query"]: [c["word"] for c in d["cards"]] for d in recorded}
        for idx,expected in enumerate([{"尿袋","奶媽"},{"睇","探","睇住"},{"紅蘿蔔","甘筍"}]):
            examples.nth(idx).click()
            expect(examples.nth(idx)).to_have_attribute("aria-pressed","true")
            expect(words).to_have_text(cards[SAMPLES[idx]])
            assert "q="+SAMPLES[idx] in unquote(css("#methodTry").get_attribute("href"))
            for step,label in enumerate(STEPS):
                stages.nth(step).click()
                expect(stages.nth(step)).to_have_attribute("aria-pressed","true")
                expect(css("#methodLog small").first).to_have_text("INPUT")
                expect(css("#methodLog small").last).to_contain_text("OUTPUT")
                if label=="双语扩展":
                    expect(css("#methodLog .method-input")).to_contain_text(SAMPLES[idx])
                    expect(css("#methodLog .method-output dt")).to_have_text(["语境","普通话","粤语"])
                if label=="多源检索":
                    expect(css("#methodExplanation")).to_contain_text("词网")
                if label=="读音与例句":
                    expect(css("#methodExplanation")).to_contain_text("粤拼")
                check_log()
                format_toggle.click()
                expect(format_toggle).to_have_attribute("aria-pressed","true")
                blocks=css("#methodLog pre").all_text_contents()
                assert len(blocks)==2 and all(isinstance(json.loads(s),(dict,list)) for s in blocks)
                check_log()
                format_toggle.click()
            assert expected.issubset(set(words.all_text_contents()))
            for word in words.all():
                word.click()
                expect(css("#methodInspector")).to_be_visible()
                expect(css("#methodInspector")).to_contain_text(word.inner_text())
                css("#methodClose").click()
                expect(css("#methodInspector")).to_be_hidden()
        stages.nth(2).click()
        stages.nth(2).press("ArrowRight")
        expect(stages.nth(3)).to_be_focused()
        expect(stages.nth(3)).to_have_attribute("aria-pressed","true")
        stages.nth(3).press("ArrowLeft")
        expect(stages.nth(2)).to_be_focused()
        expect(stages.nth(2)).to_have_attribute("aria-pressed","true")
        examples.first.click()
        expect(stages.first).to_have_attribute("aria-pressed","true")

    def check_proof(card):
        proof = card.locator(".card-proof")
        expect(proof.locator(":scope>summary")).to_have_text("依据")
        assert proof.evaluate("""el=>{
          const trigger=el.querySelector("summary"), rows=[...el.querySelectorAll(".proof-row")].filter(r=>r.offsetHeight);
          const rect=trigger.getBoundingClientRect(), edge=el.getBoundingClientRect().right;
          const labels=rows.map(r=>r.querySelector(".proof-label"));
          const values=rows.map(r=>r.querySelector(".proof-body"));
          const refs=Array.from(el.querySelectorAll(".sources a"), a=>a.href);
          return rows.length>=3 && rect.width>=44 && Math.abs(edge-rect.right)<1 &&
            parseFloat(getComputedStyle(trigger).fontSize)<parseFloat(getComputedStyle(values[0]).fontSize) &&
            new Set(values.map(v=>v.getBoundingClientRect().left)).size===1 &&
            new Set(labels.concat(values).map(v=>getComputedStyle(v).lineHeight)).size===1 &&
            refs.length===new Set(refs).size && refs.length>0 && el.scrollWidth<=el.clientWidth;
        }"""), proof.inner_text()
        for text in ["词义", "粤拼", "来源"]:
            expect(proof).to_contain_text(text)
        assert "每个粤拼按钮" not in proof.inner_text()
    page.goto(url)
    expect(css("#previewNote")).to_be_visible()
    expect(css("#quotaLabel")).to_have_text("限额")
    expect(css("#aiSummary")).to_have_accessible_name("今日 DeepSeek 限额")
    expect(css(".settings-panel h2")).to_have_text("今日 AI 限额")
    expect(css("#refreshQuota")).to_have_text("刷新限额")
    assert not tasks and not external
    assert not any(a.startswith("assets/parts/") for a in assets)
    check_glass(".brand,.tools,.settings-panel,.section-search,.play-icon,#enhance")
    check_glass("#suggestions a[data-word]")
    expect(css("#suggestions a")).to_have_text(SAMPLES)
    expect(css("#suggestions > span").first).to_have_text("试试看")
    expect(css(".section-search .glass-key")).to_have_count(3)
    search=css("#searchForm .section-search")
    rim=search.evaluate("el=>getComputedStyle(el).getPropertyValue('--nav-rim')")
    css("#query").focus()
    assert search.evaluate("el=>getComputedStyle(el).getPropertyValue('--nav-rim')")!=rim
    search.hover()
    assert search.evaluate("el=>el.style.getPropertyValue('--shine-x').endsWith('px')")
    expect(css("#homeWord")).to_have_text("瞓覺覺豬")
    expect(css("#homeSound")).to_have_text("fan3 gaau4 gaau1 zyu1")
    css("#homePlay").click()
    wait_until("document.querySelector('#homeAudio').currentTime>0.04")
    expect(css("#homePlay")).to_have_attribute("aria-pressed","true")
    css("#homePlay").click()
    expect(css("#homePlay")).to_have_attribute("aria-pressed","false")
    assert not tasks
    print("Home · no dictionary download on open, local audio advances and stops", flush=True)

    check_method()
    expect(css("#methodTrace")).to_be_hidden()
    exercise_method()
    css("#backToQuery").click()
    expect(css("#toggleTrace,#searchInfo,#steps")).to_have_count(0)
    expect(css('a[href*="/portfolio/"]')).to_have_count(0)
    expect(css(".brand")).to_have_attribute("href","./")
    expect(css('.footer-nav a[href*="github.com"]')).to_have_attribute("target","_blank")
    expect(css("#homeEntry")).to_be_visible()
    assert not tasks and not external
    print("Method · six stages, both formats, recorded card paths and manual navigation without paid requests",flush=True)
    def settled():
        expect(css("#lookupStage")).to_have_text("检索完成", timeout=12000)
        expect(css("#resultMethod")).to_be_visible()
        expect(css("#resultMethod")).to_have_accessible_name("本次查询原理")
        assert page.evaluate("window.lookupResult.query") == css("#heading h2").inner_text()
        expect(css("#progress")).to_be_empty()
        expect(css("#content .result-card:empty")).to_have_count(0)
    page.locator("#query").fill("充电宝")
    page.wait_for_timeout(120)
    assert not tasks
    flags["delay"] = flags["holdModel"] = True
    lookup("充电宝")
    expect(css(".primary h3")).to_have_text("尿袋")
    assert deferred, "Local results cannot wait for the region table"
    expect(css("#lookupStage")).to_have_text("正在进行双语扩展…")
    expect(css("#resultMethod")).to_be_hidden()
    pending_model.pop().continue_()
    expect(css("#lookupStage")).to_have_text("正在进行多源检索…")
    expect(css("#resultMethod")).to_be_hidden()
    assert not page.evaluate("window.lookupResult")
    blocks = sum(a.startswith("assets/parts/words-hk/") for a in assets)
    assert 0 < blocks < 6, blocks
    # Only direct evidence, never provisional definitions or totals.
    def confirmed_heads():
        expect(css(".card h3")).to_have_text(["尿袋","充電寶"])
        expect(css(".primary .reading code").first).to_have_text("niu6 doi2")
        expect(css(".primary .play").first).to_be_visible()
        expect(css(".card .meters,.card .meaning-line,.card .example,#heading .count,#folded button")).to_have_count(0)
        assert not any(word in css("#content").inner_text() for word in ["外置叉電器","powerbank","portable charger"])
    confirmed_heads()
    css("#clearQuery").click()
    expect(css("#query")).to_have_value("")
    expect(css("#heading h2")).to_have_text("充电宝")
    confirmed_heads()
    assert tasks == ["api/expand"]
    source=css(".primary .card-proof")
    source.locator("summary").first.press("Enter")
    expect(source).to_have_attribute("open","")
    flags["delay"] = False
    for req in deferred:
        assert "充電寶" in unquote(req.request.url)
        region = {"title":"Module:dialect synonyms/zh/充電寶","revisions":[{"revid":123,
                  "slots":{"main":{"content":'["Hong Kong"] = {"尿袋"}'}}}]}
        req.fulfill(json={"query":{"pages":[region]}},headers={"Access-Control-Allow-Origin":"*"})
    deferred.clear()
    expect(css("#lookupStage")).to_have_text("正在进行语境辨析…")
    expect(css("#resultMethod")).to_be_hidden()
    confirmed_heads()
    flags["holdModel"] = False
    pending_model.pop().continue_()
    settled()
    expect(css("#query")).to_have_value("")
    expect(css("#heading .count")).to_have_text("3 个说法")
    expect(css(".primary .meaning-line")).to_contain_text("和朋友借充电宝时")
    assert page.evaluate("window.lookupResult.analyzed")
    expect(source).to_have_attribute("open","")
    check_proof(css(".primary"))
    expect(css(".primary .meters")).to_contain_text("口语很常用")
    expect(css(".primary .meters")).to_contain_text("书面较少用")
    expect(source).to_contain_text("由 DeepSeek 根据当前用法估计")
    expect(source).to_contain_text("香港")
    expect(source).to_contain_text("普通话反查「移动电源」")
    expect(source).to_contain_text("粤语词头「尿袋」")
    assert not any(m in source.inner_text() for m in ["/100","/5","匹配分"])
    expect(source.locator('a[href*="words.hk"]').first).to_be_visible()
    source.locator("summary").first.click()
    assert "外置叉電器" not in css("#content").inner_text()
    expect(source).to_contain_text("外置叉電器")
    before=list(tasks)
    css("#resultMethod").click()
    expect(css("#methodCurrent")).to_have_attribute("aria-pressed","true")
    expect(css("#methodLog")).to_contain_text("移动电源")
    expect(css("#methodLog")).to_contain_text("尿袋")
    examples.last.click()
    css("#backToQuery").click()
    assert tasks==before
    speaker=css(".primary .play").first
    check_audio_center(speaker)
    speaker.click()
    check_audio_center(speaker)
    expect(speaker).to_have_attribute("data-audio-method","hk-recordings")
    check_glass(".primary .play")
    expect(css(".primary .translation").first).to_contain_text("充电宝")
    expect(css(".card .translation:visible")).to_have_count(3)
    assert tasks == ["api/expand","api/analyze"], tasks
    print("Lookup · local first, independent cards, bilingual expansion, evidence and audio",flush=True)

    css("#question").fill("怎么说得更自然？")
    css("#askButton").click()
    expect(css(".chat-assistant")).to_have_count(1)
    expect(css("#chatQuota")).to_contain_text("离线示例")
    source.locator("summary").first.click()
    assert tasks == ["api/expand","api/analyze","api/chat"]
    check_method(current=True)
    expect(words).to_have_text(["尿袋","充電寶","奶媽"])
    expect(css("#methodTraceTitle")).to_contain_text("3 种说法")
    css("#methodTraceTitle").click()
    expect(css(".method-result h3 span[lang=yue-Hant]")).to_have_text(["尿袋","充電寶","奶媽"])
    for row in css(".method-result").all():
        expect(row).to_contain_text("查找路径")
        expect(row).to_contain_text("来源")
        expect(row).to_contain_text("有义项记录")
    assert "怎么说得更自然" not in css("#methodTraceBody").inner_text()
    # The recorded query can have the same name, but its cards and live evidence must not mix.
    examples.first.click()
    expect(css("#methodTrace")).to_be_hidden()
    expect(css("#methodTraceBody")).to_be_empty()
    css("#methodCurrent").click()
    expect(css("#methodTrace")).to_be_visible()
    expect(words).to_have_text(["尿袋","充電寶","奶媽"])
    page.go_back()
    expect(css(".chat-assistant")).to_have_count(1)
    expect(source).to_have_attribute("open","")
    assert tasks == ["api/expand","api/analyze","api/chat"]
    css("#aiSummary").click()
    expect(css(".settings-panel")).to_be_visible()
    expect(css("#quotaLimit")).to_have_text("¥5.00")
    assert css("#quotaBalance").inner_text().startswith("¥4.")
    page.keyboard.press("Escape")
    expect(css(".settings-panel")).to_be_hidden()
    # A corpus translation can be compared on demand. A model translation
    # should not prompt to pay for the same translation again.
    expect(source.get_by_text("请 AI 对照翻译",exact=True)).to_have_count(0)
    last_url, request_count = page.url, len(tasks)
    css("#query").fill("充电宝")
    css("#query").fill("")
    css("#query").press("Enter")
    expect(css("#homeEntry")).to_be_hidden()
    expect(css(".primary h3")).to_have_text("尿袋")
    css("#query").fill("胡萝卜")
    expect(css("#heading h2")).to_have_text("充电宝")
    css("#clearQuery").click()
    expect(css("#query")).to_be_focused()
    expect(css(".chat-assistant")).to_have_count(1)
    expect(source).to_have_attribute("open","")
    assert page.evaluate("window.lookupResult.query")=="充电宝"
    assert page.url==last_url and len(tasks)==request_count
    css("#question").fill("还可以怎样说？")
    css("#askButton").click()
    expect(css(".chat-assistant")).to_have_count(2)
    assert tasks[request_count:]==["api/chat"]
    lookup("红萝卜")
    settled()
    expect(css(".primary h3")).to_have_text("紅蘿蔔")
    expect(css(".chat-assistant")).to_have_count(0)
    source.locator("summary").first.click()
    source.get_by_text("请 AI 对照翻译",exact=True).first.click()
    expect(source).to_contain_text("AI 对照译文")
    expect(source).to_contain_text("白萝卜可能比胡萝卜贵")
    assert tasks[-3:]==["api/expand","api/analyze","api/example"]
    lookup("看电影")
    settled()
    expect(css(".primary h3")).to_have_text("睇戲")
    tot=len(tasks)
    lookup("充电宝")
    settled()
    assert len(tasks)==tot, tasks
    page.reload()
    expect(css(".primary h3")).to_have_text("尿袋")
    settled()
    expect(css("#enhance")).to_be_visible()
    for width in (320,390):
        page.set_viewport_size({"width":width,"height":800})
        fits()
        assert css(".result-actions").evaluate("""row=>{
          const [label,button]=[...row.children].map(el=>el.getBoundingClientRect());
          return label.right<button.left && Math.abs(label.top+label.bottom-button.top-button.bottom)<1;
        }"""), "The lookup status and AI button should share a row"
    page.set_viewport_size({"width":1280,"height":900})
    assert len(tasks)==tot, "History/share/reload may not start paid requests"
    print("AI · shared currency budget, cache, follow-up, on-demand translation, passive reload",flush=True)

    flags["offline"] = True
    lookup("看")
    settled()
    labels=["看电影","看书","看医生","看管东西","探望朋友"]
    expect(css("#contexts a")).to_have_text(labels)
    check_glass("#contexts a")
    expect(css(".primary h3")).to_have_text("睇")
    assert page.evaluate("window.lookupResult.analyzed")
    expect(css("#heading")).to_contain_text("6 个说法")
    before = list(tasks)
    check_method(current=True)
    expect(css(".method-result")).to_have_count(6)
    trace_words=css(".method-result h3 span[lang=yue-Hant]").all_text_contents()
    expect(words).to_have_text(trace_words)
    assert set(trace_words)=={"睇","探","睇住","睇戲","睇書","睇醫生"}
    for row in css(".method-result").all():
        expect(row).to_contain_text("查找路径")
        expect(row).to_contain_text("《粤典》")
    for label in labels:
        expect(css("#methodTraceBody")).to_contain_text(label)
    css(".back-to-query").click()
    assert tasks==before,(tasks,before)
    css("#folded button").click()
    settled()
    expect(css(".card h3")).to_have_text(trace_words)
    assert tasks==before,(tasks,before)
    for label,word in zip(labels,["睇戲","睇書","睇醫生","睇住","探"]):
        n=len(tasks)
        css("#contexts").get_by_text(label,exact=True).click()
        expect(css("#contexts [aria-current]")).to_have_text(label)
        expect(css(".primary h3")).to_have_text(word)
        settled()
        expect(css(".primary h3")).to_have_text(word)
        expect(css(".primary .translation").first).to_be_visible()
        expect(css("#query")).to_have_value("看")
        assert "q=看&context="+label in unquote(page.url)
        assert tasks[n:]==["api/analyze"], (label, tasks[n:])
        assert materials[-1]["query"]=="看" and materials[-1]["context"]==label
        if label=="看书":
            assert "宣讀" not in css("#content").inner_text()
            before=list(tasks)
            css("#resultMethod").click()
            expect(css("#methodCurrent")).to_have_attribute("aria-pressed","true")
            expect(css("#methodQuestion")).to_contain_text(label)
            expect(css("#methodLog .method-input dd")).to_have_text(["看",label])
            page.go_back()
            expect(css("#contexts [aria-current]")).to_have_text(label)
            assert tasks==before
        if label=="看管东西":
            css("#question").fill("能举个例子吗？")
            css("#askButton").click()
            expect(css(".chat-assistant")).to_have_count(1)
            assert materials[-1]["query"]=="看" and materials[-1]["context"]==label
    tot=len(tasks)
    # These two phrases have no direct local match. Historical navigation
    # must not silently start a new model request to reconstruct the analysis.
    for navigate,previous in [(page.go_back,"看管东西"),(page.go_forward,"探望朋友")]:
        navigate()
        expect(css("#contexts [aria-current]")).to_have_text(previous)
        settled()
        expect(css("#content")).to_contain_text("没有找到")
        expect(css("#enhance")).to_be_visible()
        expect(css(".meters")).to_have_count(0)
        assert len(tasks)==tot
    css("#enhance").click()
    expect(css(".primary h3")).to_have_text("探")
    settled()
    assert len(tasks)==tot
    print("Contexts · five senses, correct primary words, examples, history and chat scope",flush=True)
    lookup("做 gym")
    expect(css(".primary h3")).to_have_text("做gym")
    mixed=css(".primary .reference-reading .play").first
    check_audio_center(mixed)
    mixed.click()
    expect(mixed).to_have_attribute("data-audio-method","hk-recordings gb-neural",timeout=35000)
    lookup("一take過")
    expect(css(".primary h3")).to_have_text("一 take 過")
    print("Mixed input · spacing, Cantonese syllables and British speech synthesis passed", flush=True)
    for term in ["训觉觉猪","瞓覺覺豬"]:
        lookup(term)
        expect(css(".primary h3")).to_have_text("瞓覺覺豬")
        settled()
        expect(css(".primary .reading code").first).to_have_text("fan3 gaau4 gaau1 zyu1")
        css(".primary .card-proof>summary").click()
        alternate=css(".primary .reading-credit .play").first
        expect(alternate).to_have_attribute("aria-label","播放「瞓覺覺豬」fan3 gaau4 gaau2 zyu1")
        check_audio_center(alternate)
        alternate.click()
        expect(alternate).to_have_attribute("data-audio-method","hk-recordings")
    page.evaluate("""()=>{for(const term of ['休息','看','睡觉','充电宝']){
        document.getElementById('query').value=term;
        document.getElementById('searchForm').requestSubmit();
    }}""")
    expect(css(".primary h3")).to_have_text("尿袋")
    page.reload()
    expect(css(".primary h3")).to_have_text("尿袋")
    settled()
    css("#query").fill("<invalid>")
    css("#searchForm .submit").click()
    expect(css("#progress")).to_contain_text("48")
    css("#clearQuery").click()
    expect(css("#progress")).to_be_empty()
    expect(css(".primary h3")).to_have_text("尿袋")
    css(".brand").click()
    expect(css("#homeEntry")).to_be_visible()
    print("Navigation · ambiguity, external outage, aliases, reload, forward/back, rapid switching", flush=True)

    for width in [320,360,375,390,430,560,700,701,760,761,960,1440]:
        page.set_viewport_size({"width":width,"height":846})
        fits()
        css("#aiSummary").click()
        fits()
        page.keyboard.press("Escape")
        check_method()
        check_slider()
        examples.last.click()
        check_slider()
        check_log()
        format_toggle.click()
        check_log()
        format_toggle.click()
        css("#backToQuery").click()
        lookup("充电宝")
        settled()
        fits()
        check_audio_center(css(".primary .play").first)
        css(".primary .card-proof>summary").click()
        check_proof(css(".primary"))
        fits()
        n=len(tasks)
        css("#resultMethod").click()
        expect(css("#methodPage")).to_be_visible()
        expect(css("#methodCurrent")).to_have_attribute("aria-pressed","true")
        check_slider()
        check_log()
        css("#methodTraceTitle").click()
        fits()
        css("#backToQuery").click()
        expect(css(".primary .card-proof")).to_have_attribute("open","")
        assert n==len(tasks)
        expect(css("#resultMethod")).to_be_visible()
        css("#clearQuery").click()
        expect(css(".primary h3")).to_have_text("尿袋")
        css(".brand").click()
        expect(css("#homeEntry")).to_be_visible()
        css("#toggleTheme").click()
        fits()
    page.emulate_media(reduced_motion="reduce")
    check_method()
    assert css("#methodLink").evaluate("el => parseFloat(getComputedStyle(el).transitionDuration)")==0
    css("#backToQuery").click()
    print("Layout · 12 viewport widths, themes, glass slider, compact data panel and evidence", flush=True)
    flags["breakCore"]=True
    page.goto(url+"?q=休息")
    expect(css("#progress")).to_contain_text("词库暂不可用")
    expect(css("#lookupStage")).to_have_text("检索失败")
    expect(css("#resultMethod")).to_be_hidden()
    flags["breakCore"]=False
    lookup("休息")
    expect(css(".primary h3")).to_be_visible()
    assert not errors, errors
    print("Recovery · index reload succeeded, no uncaught errors",flush=True)


def expansion_and_fallback(browser, url):
    """No curated card exists for either query. Use fixtures but inspect actual local dictionary evidence."""
    page = browser.new_page(viewport={"width": 840, "height": 820})
    errors, tasks = [], []
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.set_default_timeout(9000)
    block = False
    def route(r):
        request = r.request
        if not request.url.startswith(url):
            return r.abort()
        if request.url.startswith(url+"api/") and not request.url.endswith("/quota"):
            task = request.url.rsplit("/",1)[1]
            tasks.append((task,request.post_data_json["material"]))
            if block:
                return r.fulfill(status=429, json={"error":"budget","quota":{
                    "preview":True,"limited":True,"budget":{"limitFen":500,"remainingFen":0}}})
        r.continue_()
    page.route("**/*", route)
    css=page.locator
    def submit(q):
        css("#query").fill(q)
        css("#query").press("Enter")
        expect(css("#heading h2")).to_have_text(q)
        expect(css("#lookupStage")).to_have_text("检索完成")
    page.goto(url+"?q=随身储电器")
    expect(css("#content")).to_contain_text("没有找到")
    css("#resultMethod").click()
    expect(css("#methodCurrent")).to_have_attribute("aria-pressed","true")
    expect(css("#methodQuestion")).to_contain_text("随身储电器")
    expect(css("#methodWords button")).to_have_count(0)
    css("#backToQuery").click()
    assert not tasks
    css("#enhance").click()
    expect(css("#lookupStage")).to_have_text("检索完成")
    expect(css(".card h3")).to_have_text(["尿袋","充電寶","奶媽"])
    assert [t for t,_ in tasks]==["expand","analyze"]
    rows={c["word"]: c for c in tasks[-1][1]["candidates"]}
    assert [e["id"] for e in rows["尿袋"]["evidence"]]==["d90587/0"]
    assert "d120056/0" in [e["id"] for e in rows["充電寶"]["evidence"]]
    expect(css(".primary .card-proof")).to_contain_text("普通话反查「移动电源」")
    expect(css(".primary .card-proof")).to_contain_text("粤语词头「尿袋」")
    submit("花")
    expect(css("#contexts a")).to_have_text(["一朵花","花钱"])
    n=len(tasks)
    for context,word in [("一朵花","花"),("花钱","使錢")]:
        css("#contexts").get_by_text(context,exact=True).click()
        expect(css("#contexts [aria-current]")).to_have_text(context)
        expect(css("#lookupStage")).to_have_text("检索完成")
        expect(css(".primary h3")).to_have_text(word)
        assert tasks[-1][1]["context"]==context
        expect(css(".primary .translation").first).to_be_visible()
    assert [t for t,_ in tasks[n:]]==["analyze","analyze"]
    n=len(tasks)
    submit("做 gym")
    expect(css("#chat")).to_be_hidden()
    expect(css("#enhance")).to_be_hidden()
    assert n==len(tasks)
    submit("骑车")
    expect(css("#heading .count")).to_have_text("1 个说法")
    expect(css(".card h3")).to_have_text(["踩單車"])
    expect(css(".primary .meaning-line")).to_have_text("骑自行车时可以说「踩單車」。")
    expect(css(".primary .collocation")).to_contain_text("踩單車返工")
    expect(css(".primary .collocation")).to_contain_text("骑车上班")
    expect(css(".primary .card-proof")).to_contain_text("由 DeepSeek 补充")
    expect(css("#chat")).to_be_visible()
    n=len(tasks)
    block=True
    submit("充电宝")
    expect(css("#quotaBalance")).to_have_text("¥0.00")
    expect(css("#keyStatus")).to_contain_text("今日 AI 限额已用完")
    expect(css("#aiNotice")).to_contain_text("限额不足")
    expect(css("#enhance")).to_be_hidden()
    expect(css(".card h3")).to_have_text(["尿袋","充電寶","奶媽"])
    expect(css(".card .meters")).to_have_text(["常用度资料不足"]*3)
    expect(css("#contexts a")).to_have_count(0)
    css(".primary .play").first.click()
    expect(css(".primary .play").first).to_have_attribute("data-audio-method","hk-recordings")
    assert [t for t,_ in tasks[n:]]==["expand"]
    assert not errors,errors
    page.close()
    print("Expansion · reverse index, headword evidence, dynamic contexts, budget fallback and audio",flush=True)


def samples(browser,url):
    page=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True)
    page.set_default_timeout(6500)
    page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    page.goto(url)
    expect(page.locator("#suggestions a")).to_have_text(SAMPLES)
    search = page.locator("#searchForm .inputrow")
    empty_height = search.bounding_box()["height"]
    page.locator("#query").fill("看")
    expect(page.locator("#clearQuery")).to_be_visible()
    assert search.bounding_box()["height"] == empty_height, "Clear button resized search field"
    page.locator("#clearQuery").tap()
    expect(page.locator(".pointer-wave")).to_have_count(0)
    for term,example in zip(SAMPLES,["充电宝","看球","紅蘿蔔"]):
        page.locator("#methodLink").tap()
        page.locator("#methodExamples").get_by_text(term,exact=True).tap()
        expect(page.locator("#methodPage")).to_be_visible()
        page.locator("#methodTry").tap()
        expect(page.locator("#query")).to_have_value(term)
        expect(page.locator(".primary h3")).to_be_visible()
        expect(page.locator("#lookupStage")).to_have_text("检索完成")
        expect(page.locator("#resultMethod")).to_be_visible()
        expect(page.locator(".primary .translation").first).to_contain_text(example)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".primary mark.short-term").evaluate_all(
            "marks=>marks.every(m=>m.getClientRects().length<=1)")
        if term=="红萝卜":
            words=page.locator(".card h3").all_text_contents()
            assert set(words)=={"紅蘿蔔","甘筍","胡蘿蔔"}
            page.locator("#methodLink").tap()
            page.locator("#methodTraceTitle").tap()
            expect(page.locator(".method-result h3 span[lang=yue-Hant]")).to_have_text(words)
            expect(page.locator("#methodTraceBody")).to_contain_text("胡萝卜")
            page.locator("#backToQuery").tap()
        page.locator("#clearQuery").tap()
        page.locator("#suggestions a",has_text=term).tap()
        expect(page.locator("#query")).to_have_value(term)
        expect(page.locator("#lookupStage")).to_have_text("检索完成")
    for term,example in [("睡觉","夜深了"),("看电影","电影院"),("休息","歇一会儿")]:
        page.locator("#query").fill(term)
        page.locator("#searchForm .submit").tap()
        expect(page.locator("#lookupStage")).to_have_text("检索完成")
        expect(page.locator(".card .translation").filter(has_text=example).first).to_be_visible()
    expect(page.locator("#quotaLimit")).to_have_text("¥5.00")
    page.locator("#showCredits").tap()
    expect(page.locator("#credits")).to_be_visible()
    page.goto(url+"licenses/")
    for link in page.locator('a[href]:not([href^="http"])').evaluate_all("els=>els.map(a=>a.href)"):
        assert link.startswith(url) and page.request.head(link).ok,link
    page.close()
    print("Mobile · sample searches, source translations and local licence links passed", flush=True)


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
            expect(page.locator(".meters").first).to_contain_text("常用度资料不足")
            page.locator("#query").fill("看")
            page.locator("#query").press("Enter")
            expect(page.locator(".primary h3")).to_have_text("睇")
            expect(page.locator("#lookupStage")).to_have_text("检索完成")
            expect(page.locator("#contexts a")).to_have_count(0)
            expect(page.locator(".meters .meter")).to_have_count(0)
            assert not tasks
        else:
            expect(page.locator("#quotaLimit")).to_have_text("¥5.00")
            assert tasks==["/api/quota"]
            if os.environ.get("SCREENSHOT"):
                page.evaluate("document.fonts.ready")
                expect(page.locator("#lookupStage")).to_have_text("检索完成")
                page.screenshot(path=os.environ["SCREENSHOT"], full_page=True, animations="disabled")
            page.locator("#enhance").click()
            expect(page.locator("#lookupStage")).to_have_text("检索完成")
            expect(page.locator("#enhance")).to_be_hidden()
            assert tasks==["/api/quota","/api/expand","/api/analyze"],tasks
            # Opening the panel refreshes once. Finish that request before simulating a failed manual refresh.
            with page.expect_response(lambda r:r.url==origin+"/api/quota" and r.request.method=="POST"):
                page.locator("#aiSummary").click()
            panel=page.locator(".settings-panel")
            expect(panel).to_be_visible()
            expect(panel.locator(".quota-line")).to_have_count(2)
            expect(panel.locator("#refreshQuota")).to_be_enabled()
            expect(panel.locator("#keyStatus")).to_be_empty()
            expect(panel.locator("p:visible")).to_have_count(0)
            expect(panel.locator("#quotaPolicy")).to_have_count(0)
            page.route(origin+"/api/quota",lambda r:r.abort(),times=1)
            page.locator("#refreshQuota").click()
            expect(panel.locator("#keyStatus")).to_contain_text("暂不可用")
            page.locator("#refreshQuota").click()
            expect(panel.locator("#keyStatus")).to_be_empty()
            expect(panel.locator("p:visible")).to_have_count(0)
    assert not errors,errors
    page.close()
    print("Publication · static fallback, subfolder assets and cross-origin gateway passed",flush=True)


if __name__ == "__main__":
    with preview() as url, sync_playwright() as playwright:
        browser = getattr(playwright, os.environ.get("BROWSER","chromium")).launch()
        try:
            with preview() as demo:
                samples(browser, demo)
            with preview() as demo:
                expansion_and_fallback(browser, demo)
            published(browser, url)
            glass_feedback(browser, url)
            run(browser, url)
        finally:
            browser.close()
