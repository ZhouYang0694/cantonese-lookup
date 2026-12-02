# Cantonese Lookup · 粤语怎么说

[简体中文](README.md) · **English**　｜　[Open the dictionary](https://zhouyang0694.github.io/cantonese-lookup/) · [Look up 休息](https://zhouyang0694.github.io/cantonese-lookup/?q=休息)

How would you ask a friend for a power bank in Cantonese? A translation might give you 充電寶, while a friend in Hong Kong might call it 尿袋. Search with a Mandarin word or phrase and compare Cantonese expressions, pronunciations, examples and regional evidence side by side. The dictionary interface is in Chinese.

![A real search for 充电宝 showing 尿袋, 充電寶 and 奶媽, with Jyutping, usage labels and source examples](.github/media/power-bank.png)

This screenshot shows a dictionary-only lookup. The Cantonese definitions and examples pictured come from Words.hk. Each card identifies its source. [Words.hk licensing](https://words.hk/base/hoifong/)

## Try a lookup

1. Open the site and enter a Mandarin word or phrase. Try 充电宝 (“power bank”), 看电影 (“watch a film”) or 休息 (“rest”).
2. Compare the senses and region labels. Select **播放** beside a Jyutping reading to hear that pronunciation. Hover over a source icon, or tap it on a phone, to inspect the original entry and supporting evidence.
3. For AI features, open **DeepSeek 设置** at the top right, enter your own API key, select **启用**, and search again. In the follow-up box you can ask which expression fits a particular Mandarin sentence or request two new examples.
4. The home card features 豬豬, a Hong Kong nursery expression for sleep. Its recording and bilingual example are preloaded. Opening the page makes no model request.

| Feature | Dictionary only | With your DeepSeek key |
| --- | --- | --- |
| Compare expressions, senses, sources and regions | ✓ | ✓ |
| Read attested Jyutping, play a reading, browse source examples and available translations | ✓ | ✓ |
| Expand Mandarin and Cantonese candidates and compare related meanings | | ✓ |
| Estimate spoken and written usage, fill gaps in readings, examples and Mandarin translations | | ✓ |
| Ask follow-up questions using the search results as context | | ✓ |

## Reading a result

- **One spelling can have several sources.** A card groups evidence from Cantonese Wordnet, Words.hk and Wiktionary. Distinct attested pronunciations are retained. Region labels tell you where a source records a usage.
- **Examples and translations have separate credits.** Sense-specific dictionary examples come first, followed by Tatoeba sentences and directly linked Mandarin translations. Model-written examples and model translations are labeled individually. Long sentences open around the highlighted word and can be expanded.
- **The two five-segment scales** show estimated spoken and written usage. An empty scale means the sense has not been scored. Ranking combines meaning, everyday spoken use and the narrowness of the context. Open the information icon for the reasoning.
- **Reading sources and audio sources are identified separately.** Hong Kong speaker recordings are joined according to the selected Jyutping and tone, with prepared synthetic clips for known gaps. English words use British pronunciations and the locally running Cori voice. A mixed form such as 做 gym is spoken in both languages. An unknown English spelling is labeled when read out letter by letter.

## What happens during a search

1. Chinese Open Wordnet supplies related Mandarin expressions and links to Cantonese Wordnet through shared ILI sense identifiers. In parallel, the app queries Words.hk headwords, its Mandarin reverse index, and regional tables from Wiktionary.
2. The app expands candidates and compares senses, parts of speech and independent evidence. With AI enabled, DeepSeek can also suggest additional expressions. Model-only suggestions stay identifiable.
3. Each sense receives a match score. A card ranks by its best-supported sense, the spoken usage estimate and any contextual restriction. With AI enabled, a score of **75/100** triggers automatic completion of missing examples and Mandarin translations. Other senses can be completed on demand. Scores are estimates.
4. Words.hk is served from an edition reconciled with the publisher’s complete CSV. The wordnets use pinned datasets. Wiktionary and Tatoeba supplement results online, with a bundled sentence snapshot when the corpus API is unavailable. Audio assets load on demand. The first neural English playback downloads roughly 28 MiB of model data in small parts, reused within the page.

This edition contains **53,206 entries with definitions** from the official Words.hk CSV. The Mandarin reverse index retains 20,466 mappings aligned to the corresponding senses. The release preserves the publisher’s editorial status. [Edition record](docs/assets/words-hk-edition.json)

## Keys and costs

The public site is hosted on GitHub Pages. Your API key stays in page memory and is sent directly to the official DeepSeek endpoint by your browser. Refresh the page or choose **关闭并清除密钥** to clear it. AI requests send the query, relevant evidence and any follow-up text to DeepSeek. Online dictionaries receive the terms needed for their lookups. One search can make several model calls, billed to the DeepSeek account that supplied the key. [DeepSeek pricing](https://api-docs.deepseek.com/quick_start/pricing)

## Run locally or maintain the app

Clone the repository or extract its ZIP, then run this command from its root:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open the [local dictionary](http://127.0.0.1:8000/). The repository includes a runnable static site, dictionary snapshots and on-demand audio resources. Use a recent Safari, Chrome, Edge or Firefox with the files served over HTTP.

| Path | Purpose |
| --- | --- |
| `src/` | Page template and shared lookup logic. See `ranking.js` for scores and `model.js` for model interaction. |
| `docs/` | GitHub Pages site, including the speech worker, styles and data assets. |
| `scripts/build.py` | Standard-library Python build. Run `python3 scripts/build.py` after editing `src/`. |
| `gateway/` | Optional invitation-only gateway. The public Pages site uses visitors’ own keys directly. |

To prepare the invitation-only edition, run `python3 scripts/build.py --internal` with Node.js available. Build outputs go to the Git-ignored `private/` directory. The gateway authenticates invitations and reads the provider key from the server environment. Both editions share the same lookup logic. [Gateway setup](gateway/README.md)

## License and credits

Original software is licensed under the **PolyForm Noncommercial License 1.0.0** for personal learning and other permitted noncommercial purposes. Third-party dictionaries, example sentences, recordings, models and libraries retain their own terms. The source controls on each card lead to the underlying entries. [Software license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
