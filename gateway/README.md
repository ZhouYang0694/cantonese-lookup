# 粤语词典网关 · Dictionary gateway

公开网页由 GitHub Pages 提供。Cloudflare Worker 只接受固定的词典任务，负责调用 DeepSeek 和执行用量限制。没有网关时，纯静态版仍可查词和听读音。

## 本地预览

在仓库根目录使用 Node.js 24+。

```sh
python3 -B scripts/build.py
node scripts/preview.mjs --demo
```

[预览首页](http://127.0.0.1:8470/)只监听 `127.0.0.1`，可用环境变量 `PORT` 调整端口。没有实测记录时只查词典。可在本机放置已脱敏的 `local/replay.jsonl`，每行一条真实请求和答复，仅包含 `task`（expand 或 analyze）、`material`、`draft` 与 `usage`。不要保存密钥、请求头、用户标识或私人查询。记录不随仓库发布，服务端也不自动记录。只有检索资料逐项吻合才会回放，找不到对应记录时保留词典结果。预览使用内存 SQLite 模拟额度，重启后清空。公开词库按需联网。合成数据仅在浏览器回归测试显式使用 `--fixtures` 时提供。

只有需要真实联调且同意产生费用时，才在本机安全地设置进程环境变量 `DEEPSEEK_API_KEY`，改用 `node scripts/preview.mjs --live`。两个模式互斥。密钥只传给服务端进程。请勿把密钥写入命令行历史、静态目录或仓库。

本机已安装 Miniflare 5 时，可以从仓库根目录运行 `node tests/cloudflare.mjs`。它在本地 Workers 运行时以临时 D1 测试并发预留，将全部上游调用交给测试响应。

## 公开版配置

以下步骤用于获准发布后的部署。本地编译和测试无需创建云资源。

1. 在 Cloudflare 为词典单独建立 D1 数据库。把 [配置模板](wrangler.example.toml) 复制为同目录下被 Git 忽略的 `wrangler.toml`，填入数据库名称和实际 ID，保留绑定名 `DB`，执行 [schema.sql](schema.sql)。它只创建 `yue_budget` 表、索引和清理触发器。升级已有网关也须执行，旧表和历史记录不会迁移或删除。为避免切换日重复分配预算，可在北京时间零点切换。[D1 配置说明](https://developers.cloudflare.com/d1/get-started/)
2. 公开版入口为 `gateway/public.mjs`，业务代码在 `gateway/service.mjs`。`SITE_ORIGIN` 必须精确匹配前端的协议、主机和可选端口。本项目使用 `https://zhouyang0694.github.io`，不要加 `/cantonese-lookup/` 或末尾斜杠。它限定浏览器来源，同域其他路径共享这个来源。
3. 用 [Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) 配置 `DEEPSEEK_API_KEY` 和一个独立随机的 `QUOTA_SECRET`。建议后者取至少 32 字节的安全随机值并编码成文本。公开配置、网页和日志都不要包含这两个值。运行时绑定缺失会返回 503。
4. 发布 Worker，取得实际 HTTPS 地址。确认前端来源对 `/api/quota` 的预检和查询成功，再在仓库根目录执行 `python3 -B scripts/build.py --api-origin https://api.example.org`，用真实 Worker 来源替换示例。前端构建只写入公开来源及对应 CSP。每次重新构建公开 AI 版都要带上该参数。
5. 审计静态目录，再发布 `docs/`。确认打开带 `?q=` 的分享链接、刷新或前进后退不启动付费任务。首次主动查询先请求 `expand`，再对照词典候选请求 `analyze`。追问只请求 `chat`。已缓存的相同扩展和辨析可以跳过。确认预算不足时保留词典和试听功能。

服务端按 [DeepSeek JSON 输出协议](https://api-docs.deepseek.com/guides/json_mode) 发起请求，固定使用 `deepseek-flash` 非思考模式。模型选择、任务指令和最大输出由服务端控制。[模型与计费说明](https://api-docs.deepseek.com/quick_start/pricing/)

## 全站预算

| 配置变量 | 默认值 | 含义 |
| --- | ---: | --- |
| `DAILY_BUDGET_FEN` | 500 | 全站共享的每日人民币预算，单位为分。设置为 0 暂停全部模型任务。 |
| `PER_MINUTE_LIMIT` | 30 | 同一出口地址在北京时间当天最近 60 秒内可发起的模型请求数。 |

按北京时间零点切换日期。扩词、辨析、补例句、翻译和追问共用同一账本。余额查询不调用模型。此前的按浏览器、任务或全站次数限额和 token 上限不再读取。若从旧版升级，请清理旧变量，保留新的预算和每分钟限流设置。浏览器在当前页面缓存相同扩词、辨析和例句请求，追问不复用，失败不自动重试。

### 费用如何计算

1. 服务端按完整请求的 UTF-8 字节数另加 256 的消息开销估算输入上限，配合任务最大输出和高峰未命中价预留。数据库用一条条件插入同时检查全站余额、出口限流与请求编号。预留中的金额也占用余额。
2. 收到用量后，按[供应商用量字段](https://api-docs.deepseek.com/zh-cn/guides/kv_cache/)分别计算缓存命中、未命中和输出费用。无有效缓存拆分时按未命中结算。收到模型响应但缺少可靠用量时保留预估金额。有用量但模型内容无效时仍会结算。写入结算结果失败时只重试一次写入，不重复请求模型。
3. 上游明确拒绝且没有返回用量时立即释放预留。用户断开后，Worker 通过 [waitUntil](https://developers.cloudflare.com/workers/runtime-apis/context/#waituntil) 尽量完成原请求的结算。连接中断或超时导致没有收到结果时，预留最多计入余额两分钟。下一次读取限额或发起查询时，网关将过期的预留记为失败并清零，保留请求编号防止重复调用。已结算的记录不参与回收，同一天内迟到的用量仍可补记。
4. 回收只影响站内可用额度。上游已经处理但没有返回用量的请求仍可能产生费用。账本以一亿分之一元保存整数。前端余额向下取整到分，剩余金额低于一分时单独提示。即使余额非零，也可能不足以预留某项任务。实际费用以供应商账单为准。

[DeepSeek Flash 计价依据](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)对应的高峰单价分别为每百万 token 0.04、2、8 元。空闲价减半。程序使用北京时间工作日 9 至 12 时、14 至 18 时，并排除周末和法定节日。跨时段的 40 秒请求窗口按较高价估计。费率和日期在 [service.mjs](service.mjs) 的 `peak`、`isPeak` 和 `movableHolidays` 维护。浮动节日覆盖 2026 和 2027 年，跨年或上游调价时须复核并重跑测试。不确定的工作日按较高价预估。

匿名编号保存在浏览器，清除浏览数据或使用其他浏览器会产生新编号。共享出口的访问者共用短时限额。浏览器的来源检查和匿名编号都不能证明身份。异常流量可在边缘另加限流。

## 接口契约

仅接受 `POST` 和 CORS 预检 `OPTIONS`。请求需携带 `Origin`、`Content-Type: application/json`、`X-Yue-Visitor`（随机 UUID v4）。网关从托管平台提供的 `CF-Connecting-IP` 读取出口地址。请求体不超过 24 KiB，由 `requestId`（每次操作新建 UUID v4）和 `material` 对象组成。

| 路径 | material | 最大输出 token |
| --- | --- | ---: |
| `/api/quota` | 空对象 | 0 |
| `/api/expand` | `query` 与可选的 `context`，返回最多 5 个语境，选定语境只返回 1 个。两种语言的检索词总数至多 18，给后面的语境留出取词名额。 | 900 |
| `/api/analyze` | `query` 和至多 8 个候选的字形、义项、地区、例句与缺音标记。候选可携带至多 5 条检索语境 `contexts`，每条不超过 18 个字符。最多增加 2 个建议词。 | 3200 |
| `/api/example` | `query`、`word`、`meaning`、`sourceText`，最后一项为空时才创作新例句 | 650 |
| `/api/chat` | `query`、`question`、至多 8 个结果、最近 4 轮和去重信息 | 1800 |

除 `quota` 外，每个任务都能携带可选的 `context`。例如查「看」后选择「看书」，请求保留原词 `query`，并把「看书」作为 `context`。扩展词会进入真实词典检索，模型辨析返回的义项编号必须出自当前候选。

成功返回 `quota` 和可选的 `result`。额度包含 `day`、`preview`、`limited` 和以分计的 `budget.limitFen`、`budget.remainingFen`。没有余额时 `limited` 为真，具体请求也可能因预留不足返回 `budget`。错误返回 `error` 代码，已知额度时一并返回 `quota`。无效材料返回 400，来源拒绝 403，重复编号 409，限额 429，上游结果不可用 502，配置或计量服务不可用 503。详见[请求校验与结算](service.mjs)和[网关用例](../tests/gateway.test.mjs)。

计量库使用按日加盐的 HMAC 标识浏览器和出口地址，只保存日期、处理后的标识、操作类型、随机请求编号、时间、用量与状态。次日首次成功预留时清理更早日期的记录。代码不将搜索词、对话正文、模型答复或原始地址写入计量库。托管平台的请求日志另受平台设置控制。

## 独立邀请版

使用 `python3 -B scripts/build.py --internal` 在被忽略的 `private/` 下生成网页和 Worker。该入口和公开网关独立。部署 `private/worker.mjs`，将 `private/site/` 绑定为 `ASSETS` 并启用 `run_worker_first`。同样需要 D1 的新表结构、两个服务端密钥，以及独立的随机 `TRIAL_INVITE`。邀请值应使用至少 32 字节的随机 URL 安全字符。私下分发 `/i/<邀请值>`。网关写入 Secure、HttpOnly Cookie 后跳转到首页，同源 API 同时验证邀请和来源。

## English

Use `gateway/public.mjs` for a Pages front end and `gateway/worker.mjs` for a separate invitation-only site. Bind a dedicated D1 database as `DB`, apply `gateway/schema.sql`, and set the provider and quota secrets at runtime. The public Worker requires the exact front-end `SITE_ORIGIN`. Compile the public site with `--api-origin` followed by its HTTPS Worker origin. No secret is embedded in the build. The invitation Worker requires `TRIAL_INVITE` and an `ASSETS` binding with Worker-first routing. Both share the same accounting logic. By default, all model tasks share a daily CNY 5 budget per database (UTC+8) and a 30-call rolling minute limit per network address. A first active lookup runs expansion, dictionary retrieval and sense review. Reloading a shared URL runs dictionary lookup only. Use `--demo` to test without provider credentials or charges.
