# 邀请制内测 · Invitation-only deployment

GitHub Pages 使用访客自己的 DeepSeek Key。此目录提供独立站点使用的服务器端入口。邀请值和提供者密钥只设置在部署平台的运行时环境中。

1. 从仓库根目录运行 `python3 scripts/build.py --internal`。此命令另需 Node.js；它把网页放进 `private/site/`，并在 `private/` 生成网关入口与同版提示词。
2. 在支持 Workers 静态资源和 D1 的独立站点部署 `private/worker.mjs`。将 `private/site/` 绑定为 `ASSETS`，启用 **run_worker_first**，让所有请求先经过网关。将 D1 数据库绑定为 `DB`，对它执行仓库内的 `gateway/schema.sql`。
3. 在托管平台的 secret 管理中设置 `DEEPSEEK_API_KEY` 和随机生成的 `TRIAL_INVITE`。使用至少 32 字节的随机 URL 安全字符。可用 `DAILY_CALL_LIMIT` 设置每日调用次数，默认 1,500，按北京时间换日。
4. 私下发放该站的 `/i/<邀请值>`。网关设置 Secure、HttpOnly 邀请 Cookie 并跳转到首页。模型请求使用同源 `POST /api/chat`，由网关核对邀请、来源、任务、输入大小和配额。云端配置、真实邀请地址和生成的私有目录留在部署环境或本机。

**English.** Run `python3 scripts/build.py --internal` with Node.js available. Deploy the resulting `private/worker.mjs` on a separate Workers site, bind `private/site/` as `ASSETS` with **run_worker_first** enabled, and bind a D1 database as `DB`. Apply `gateway/schema.sql`. Configure `DEEPSEEK_API_KEY` and `TRIAL_INVITE` as runtime secrets. Use at least 32 random bytes for the URL-safe invitation. The optional `DAILY_CALL_LIMIT` defaults to 1,500 model calls per day (UTC+8). Share the invitation route privately. The gateway issues an HttpOnly cookie and authorizes same-origin model requests. The public Pages deployment serves only `docs/`.
