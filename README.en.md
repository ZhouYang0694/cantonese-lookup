# Cantonese Lookup · 粤语怎么说

[简体中文](README.md) · **English**　｜　[Open the dictionary](https://zhouyang0694.github.io/cantonese-lookup/) · [Look up 充电宝](https://zhouyang0694.github.io/cantonese-lookup/?q=充电宝)

How would you ask a friend for a power bank in Hong Kong? Look up the Mandarin term 充电宝, listen to 尿袋, and expand 充電寶 or another expression to compare examples and regional usage. The interface is in Chinese.

![A lookup for 充电宝 showing 尿袋 and two alternative expressions](.github/media/power-bank.png)

Definitions and source examples in the screenshot come from [Words.hk](https://words.hk/base/hoifong/). Results can vary with the online sources.

## Using the dictionary

- Play the home example, 瞓覺覺豬, to hear the two different tones of 覺. Searching for 训觉觉猪 also works.
- Press `/` to focus the search field. Search for 看 and choose a more specific phrase such as 看电影. Share the URL to repeat a lookup. Only the query is included in the link.
- Tap the source marks for original entries, translations and pronunciation evidence. The question mark explains the ranking. Opening an alternative loads its examples and additional readings on demand.
- **检索过程** shows the sources consulted for the current query. **查询原理** explains the process through an interactive example. Switching between the two main views preserves the current lookup.
- On sites with a configured gateway, **AI 辨析** compares usage. You can also request a missing example or translation or ask a follow-up question. The top-right menu shows your remaining allowance.

## Sources and ranking

Chinese Open Wordnet and Cantonese Wordnet share interlingual sense IDs. Lookup also uses Words.hk headwords, a machine-assisted Mandarin reverse index and related terms. The ranking considers glosses, parts of speech and sense-level evidence. Equivalent spellings can share one entry while distinct regional records remain visible.

Local results appear first. English Wiktionary can supply regional usage and more readings. Examples come from the relevant dictionary sense, then Tatoeba and a bundled corpus. Source text and translations have separate credits. The local edition remains usable when an external source is unavailable.

The [Words.hk edition](docs/assets/words-hk-edition.json) includes 53,206 entries with definitions and 20,466 aligned reverse-index rows. An index maps spellings and IDs to independently readable dictionary blocks. Opening the home page does not fetch the dictionary.

Cantonese playback joins individual Hong Kong syllable recordings using the displayed Jyutping and tones. Missing recordings can use synthetic audio. The British English voice runs locally using Piper Cori and can download about 28 MiB on first use. Mixed terms are read in segments. Estimated pronunciations are labeled.

## Optional DeepSeek features

AI runs only after an explicit action. A comparison reviews up to eight candidates and may suggest up to two more. Frequency estimates and model-generated material are labeled separately from dictionary evidence.

The server supplies the provider key. By default each browser gets **10 comparisons, examples or translations combined, plus 5 follow-ups per day**. Allowances reset at midnight UTC+8. Reusing an identical cached comparison or example in the same page costs no additional call. Site and network limits also apply. Dictionary searches and pronunciation do not use this allowance.

Online dictionary services receive the necessary search terms. AI requests can include the query, relevant entries, question and recent conversation. Avoid submitting personal information. The browser stores the theme and a random visitor identifier. The usage database stores daily pseudonymous identifiers and counters. See [gateway setup](gateway/README.md).

## Run locally

Use Python 3.10+ and Node.js 24+ from the repository root.

```sh
python3 -B scripts/build.py
node scripts/preview.mjs --demo
```

Visit the [local preview](http://127.0.0.1:8470/). The preview uses real quota logic and offline model fixtures for 充电宝, 睡觉, 看电影 and 休息. Restarting clears the in-memory database. Dictionary sources may still be queried online.

For a dictionary-only preview, serve the default build with `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs`. A plain static build with no gateway hides the AI controls.

## Maintenance and tests

The HTML templates and application logic live in `src/`. Query coordination, selective loading and ranking are in `search.js`, `lexicon.js` and `ranking.js`. The published `docs/` tree also holds the CSS, navigation, theme, speech engine and data files. Rebuild after changing source files or notices. Only a gateway-enabled release needs the `--api-origin` option. The [deployment guide](gateway/README.md) covers both the public and invitation builds.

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
