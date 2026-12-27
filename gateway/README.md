# 粤语词典网关 · Dictionary gateway

公开网页由 GitHub Pages 提供。Cloudflare Worker 只接受固定的词典任务，负责调用 DeepSeek 和执行用量限制。没有网关时，纯静态版仍可查词和听读音。

## 本地预览

在仓库根目录使用 Node.js 24+。

```sh
python3 -B scripts/build.py
node scripts/preview.mjs --demo
```

[预览首页](http://127.0.0.1:8470/)只监听 `127.0.0.1`，可用环境变量 `PORT` 调整端口。示例版用内存 SQLite 执行同一份表结构和限额逻辑。模型响应由 `scripts/fixtures.mjs` 提供，支持「充电宝」「看电影」「休息」「睡觉」。预览重启会重置额度。离线样例仅针对 AI，维基词典和 Tatoeba 仍按需联网。

只有需要真实联调且同意产生费用时，才在本机安全地设置进程环境变量 `DEEPSEEK_API_KEY`，改用 `node scripts/preview.mjs --live`。两个模式互斥。密钥只传给服务端进程。请勿把密钥写入命令行历史、静态目录或仓库。

本机已安装 Miniflare 5 时，可以从仓库根目录运行 `node tests/cloudflare.mjs`。它在本地 Workers 运行时以临时 D1 测试并发预留，将全部上游调用交给测试响应。

## 公开版配置

以下步骤用于获准发布后的部署。本地编译和测试无需创建云资源。

1. 在 Cloudflare 为词典单独建立 D1 数据库。把 [配置模板](wrangler.example.toml) 复制为同目录下被 Git 忽略的 `wrangler.toml`，填入数据库名称和实际 ID，保留绑定名 `DB`，执行 [schema.sql](schema.sql)。它只创建词典专用的表、索引和清理触发器。[D1 配置说明](https://developers.cloudflare.com/d1/get-started/)
2. 公开版入口为 `gateway/public.mjs`，业务代码在 `gateway/service.mjs`。`SITE_ORIGIN` 必须精确匹配前端的协议、主机和可选端口。本项目使用 `https://zhouyang0694.github.io`，不要加 `/cantonese-lookup/` 或末尾斜杠。它限定浏览器来源，同域其他路径共享这个来源。
3. 用 [Worker Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) 配置 `DEEPSEEK_API_KEY` 和一个独立随机的 `QUOTA_SECRET`。建议后者取至少 32 字节的安全随机值并编码成文本。公开配置、网页和日志都不要包含这两个值。运行时绑定缺失会返回 503。
4. 发布 Worker，取得实际 HTTPS 地址。确认前端来源对 `/api/quota` 的预检和查询成功，再在仓库根目录执行 `python3 -B scripts/build.py --api-origin https://api.example.org`，用真实 Worker 来源替换示例。前端构建只写入公开来源及对应 CSP。每次重新构建公开 AI 版都要带上该参数。
5. 先做静态目录审计，再发布 `docs/`。验证普通查询没有模型请求，点一次辨析只发一个请求，额度减一，追问单独计数。最后确认刷新页面和切换查询不会自动发起付费任务。

服务端按 [DeepSeek JSON 输出协议](https://api-docs.deepseek.com/guides/json_mode) 发起请求，固定使用 `deepseek-flash` 非思考模式。模型选择、任务指令和最大输出由服务端控制。[模型与计费说明](https://api-docs.deepseek.com/quick_start/pricing/)

## 限额

| 配置变量 | 默认值 | 计量范围 |
| --- | ---: | --- |
| `DAILY_LOOKUP_LIMIT` | 10 | 每个浏览器的辨析、翻译和补例句合计 |
| `DAILY_CHAT_LIMIT` | 5 | 每个浏览器的追问 |
| `DAILY_NETWORK_LIMIT` | 45 | 同一出口地址每天的模型请求 |
| `PER_MINUTE_LIMIT` | 6 | 同一出口地址在当日过去 60 秒内的模型请求 |
| `DAILY_CALL_LIMIT` | 150 | 全站当天的模型请求 |
| `DAILY_TOKEN_LIMIT` | 300000 | 全站当天预留与结算的 token 总量 |

所有日限额按北京时间零点重置。设为 0 会关闭相应额度，设 `DAILY_CALL_LIMIT=0` 可暂停全部模型任务。限额查询不调用模型。前端只缓存当前页面中的相同辨析和例句请求，追问不缓存，超时不自动重试。

服务端用一次条件插入同时检查预算、并发、浏览器、出口地址和请求编号。模型请求先按输入 UTF-8 字节数、最大输出和余量预留，再根据上游报告的实际 token 数结算。上游返回错误或无效内容时释放本次个人额度，全站和网络调用次数仍保留。取不到实际 token 数时保留预估值。客户端断开后已经提交的任务仍可能计费。这些限制无法保证准确的货币支出，费用以供应商账单为准。

匿名浏览器编号保存在本地，清除浏览数据或使用不同浏览器会产生新编号。共享出口的访问者共用网络额度。来源校验和匿名编号无法证明真实身份。公开部署时应同时观察全站限额，异常流量可在边缘额外限流。

## 接口契约

仅接受 `POST` 和 CORS 预检 `OPTIONS`。请求需携带 `Origin`、`Content-Type: application/json`、`X-Yue-Visitor`（随机 UUID v4）。网关从托管平台提供的 `CF-Connecting-IP` 读取出口地址。请求体不超过 24 KiB，由 `requestId`（每次操作新建 UUID v4）和 `material` 对象组成。

| 路径 | material | 最大输出 token |
| --- | --- | ---: |
| `/api/quota` | 空对象 | 0 |
| `/api/analyze` | `query` 和至多 8 个候选的字形、义项、地区、例句与缺音标记 | 2500 |
| `/api/example` | `query`、`word`、`meaning`、`sourceText`，最后一项为空时才创作新例句 | 650 |
| `/api/chat` | `query`、`question`、至多 8 个结果、最近 4 轮和去重信息 | 1800 |

成功返回 `quota` 和可选的 `result`。额度中包含 `day`、`preview`、`limited` 和 `lookup`、`chat` 两组 `left/limit`。错误返回 `error` 代码，已知额度时一并返回 `quota`。无效材料返回 400，来源拒绝 403，重复编号 409，限额 429，上游结果不可用 502，配置或计量服务不可用 503。详见[请求校验与结算](service.mjs)和[网关用例](../tests/gateway.test.mjs)。

计量库使用按日加盐的 HMAC 标识浏览器和出口地址，只保存日期、处理后的标识、操作类型、随机请求编号、时间、用量与状态。次日首次成功预留时清理更早日期的记录。代码不将搜索词、对话正文、模型答复或原始地址写入计量库。托管平台的请求日志另受平台设置控制。

## 独立邀请版

使用 `python3 -B scripts/build.py --internal` 在被忽略的 `private/` 下生成网页和 Worker。该入口和公开网关独立。部署 `private/worker.mjs`，将 `private/site/` 绑定为 `ASSETS` 并启用 `run_worker_first`。同样需要 D1 的新表结构、两个服务端密钥，以及独立的随机 `TRIAL_INVITE`。邀请值应使用至少 32 字节的随机 URL 安全字符。私下分发 `/i/<邀请值>`。网关写入 Secure、HttpOnly Cookie 后跳转到首页，同源 API 同时验证邀请和来源。

## English

Use `gateway/public.mjs` for a Pages front end and `gateway/worker.mjs` for a separate invitation-only site. Bind a dedicated D1 database as `DB`, apply `gateway/schema.sql`, and set the provider and quota secrets at runtime. The public Worker requires the exact front-end `SITE_ORIGIN`. Compile the public site with `--api-origin` followed by its HTTPS Worker origin. No secret is embedded in the build. The invitation Worker requires `TRIAL_INVITE` and an `ASSETS` binding with Worker-first routing. Both enforce the limits above. Use `--demo` to test without provider credentials or charges.
