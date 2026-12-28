# Cantonese Lookup · 粤语怎么说

[简体中文](README.md) · **English**　｜　[Open the dictionary](https://zhouyang0694.github.io/cantonese-lookup/) · [Look up 充电宝](https://zhouyang0694.github.io/cantonese-lookup/?q=充电宝)

How would you ask a friend for a power bank in Hong Kong? Look up the Mandarin term 充电宝, listen to 尿袋, and compare the word cards for pronunciation, usage and examples. The interface is in Chinese.

![A lookup for 充电宝 showing 尿袋 and alternative expressions](.github/media/power-bank.png)

The examples for 尿袋 and 奶媽 come from [Words.hk](https://words.hk/base/hoifong/). DeepSeek supplied the examples for 充電寶 and 隨叉 and the Mandarin translations in this screenshot.

## Using the dictionary

- Play the home example, 瞓覺覺豬, to hear the two different tones of 覺. Searching for 训觉觉猪 also works.
- Press `/` to focus the search field. Editing or clearing the field keeps the current results and follow-up conversation until you submit another query. Click the site logo to return home. With AI enabled, search for 看 and choose a suggested situation, for example 看书. The options are generated at lookup time. Share the URL to repeat a lookup. The link includes the original query (`q`) and the optional selected situation (`context`).
- During automatic analysis, you can listen to up to two headwords with direct dictionary evidence. Once analysis finishes, the page shows the result count, usage notes in Mandarin and examples, starting with up to four cards. Context-specific phrases can appear under **搭配** on the base card without increasing the total. **依据** identifies suggestions that lack a matching dictionary sense. Open **依据** for the original senses, alternative readings and example credits. Whole-word readings tied to the selected sense take precedence over inferred combinations. Duplicate exports of one source count once.
- Follow the current lookup beside the results heading. When it finishes, select **本次查询原理 ↗** to see how the results were found. Click a step or use the arrow keys to inspect its inputs and outputs. Select a word to see its sources. **查询原理 ↗** also offers three recorded examples. Exploring steps, examples and JSON uses no AI quota. Choose **试查** to run a new lookup.
- With a gateway, submitting a search or choosing a suggested term or situation starts automatic expansion and comparison. Shared links, reloads and history navigation start in dictionary mode. Choose **用 AI 辨析** to opt in from there. Follow-up questions keep the selected context.

## Sources and ranking

Chinese Open Wordnet and Cantonese Wordnet share interlingual sense IDs. Lookup also uses Words.hk headwords, a machine-assisted Mandarin reverse index and related terms. The ranking considers glosses, parts of speech and sense-level evidence. Equivalent spellings can share one entry while distinct regional records remain visible.

Local results appear first. English Wiktionary can supply regional usage and more readings. Examples come from dictionary entries, site-authored notes, Tatoeba and a bundled corpus. Source text and translations have separate credits. The local edition remains usable when an external source is unavailable.

The [Words.hk edition](docs/assets/words-hk-edition.json) includes 53,206 entries with definitions and 20,466 aligned reverse-index rows. An index maps spellings and IDs to independently readable dictionary blocks. Opening the home page does not fetch the dictionary.

Cantonese playback joins individual Hong Kong syllable recordings using the displayed Jyutping and tones. Missing recordings can use synthetic audio. The British English voice runs locally using Piper Cori and can download about 28 MiB on first use. Mixed terms are read in segments. Estimated pronunciations are labeled.

## Optional DeepSeek features

While direct lookup runs, DeepSeek proposes up to five situations with related Mandarin and Cantonese expressions. The browser checks the Mandarin reverse index and Cantonese headwords, then sends up to eight candidates for sense-level review. Up to two further suggestions are checked locally. Frequency labels describe conversational Hong Kong Cantonese and formal writing. They are site or model estimates, not measured frequencies.

The gateway holds the provider key. All users and model tasks share a default daily budget of **CNY 5**, reset at midnight UTC+8. The gateway reserves a conservative amount and settles usage based on reported tokens and the configured tariff. The provider invoice is authoritative. Exact repeats of expansions, comparisons and examples can reuse an in-page cache. Chat turns are separate. Dictionary lookup and audio remain available when the budget runs out.

Online dictionary services receive the necessary search terms. AI requests can include the query, relevant entries, question and recent conversation. Avoid submitting personal information. The browser stores the theme and a random visitor identifier. The usage database stores daily pseudonymous identifiers and usage records. See [gateway setup](gateway/README.md).

## Run locally

Use Python 3.10+ and Node.js 24+ from the repository root.

```sh
python3 -B scripts/build.py
node scripts/preview.mjs --demo
```

Visit the [local preview](http://127.0.0.1:8470/). The default is dictionary-only. With a local capture file, the server can replay previously recorded model results for identical requests. Missing or changed evidence cannot reuse an earlier analysis. Test fixtures are reserved for browser regressions. Dictionary sources may still be queried online.

For a dictionary-only preview, serve the default build with `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`. A plain static build with no gateway hides the AI controls.

## Maintenance and tests

The glass styles, hover and click handlers, and header refraction ship as local assets. To refresh them, run `python3 -B scripts/sync_glass.py --site /path/to/personal-site`. Add `--check` for a read-only comparison. Keep the adapter in `src/glass.js` and local control sizes in `docs/style.css`. Ordinary builds work without the personal site checkout.

The walkthrough in `docs/method.js` and `docs/method.css` uses the latest in-memory `lookuptrace` event or a public summary from `docs/assets/method-samples.json`. Keep raw requests, identifiers, chat and example text out of this file. The JSON view shows a summary of each step.

The HTML templates and lookup logic live in `src/`. Query coordination, selective loading, candidate merging, per-word traces and ranking are in `search.js`, `lexicon.js`, `intent.js` and `ranking.js`. Run the lexicon and browser suites when updating the dictionary. The published `docs/` tree also holds the CSS, navigation, theme, speech engine and data files. Rebuild after changing source files or notices. Only a gateway-enabled release needs the `--api-origin` option. The [deployment guide](gateway/README.md) covers both the public and invitation builds.

`scripts/prepare_words.py` reconciles a new edition and updates its directory. `scripts/lookup_assets.py` regenerates the grouped entries, directory and home audio from the bundled resources. Routine interface changes do not require either script.

```sh
node --test tests/*.test.mjs
LEXICON_SAMPLES=250000 node --test tests/lexicon.test.mjs
python3 -B tests/browser.py
python3 -B scripts/audit.py --worktree
git diff --check
```

The larger comparison checks selective lookup against the full edition. The browser suite requires Python Playwright and Chromium and intercepts external requests. The audit defaults to staged files. Use `--worktree` for local changes and `--ref HEAD` for a commit.

## Licence

Original code is licensed under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party dictionaries, examples, recordings, fonts and software retain their respective licences. Preserve the [copyright and attribution notices](THIRD_PARTY_NOTICES.md) when redistributing permitted materials.
