import prompts from "./prompts.json" with {type:"json"};
const limits = {expand:650, review:5000, choose:260, rate:2200, examples:1500, translate:8192, chat:8192};
const defaultHeaders = {"Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff", "X-Robots-Tag":"noindex, nofollow"};
const reply = (status, body = null, headers = {}) => new Response(body, {status, headers:{...defaultHeaders, ...headers}});
const welcome = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>粤语怎么说</title><body style="max-width:38rem;margin:16vh auto;padding:1.25rem;background:#f4f8f5;color:#152f2b;font:1rem/1.7 system-ui"><h1>粤语怎么说</h1><p>请从收到的内测链接打开词典。</p></body></html>';
function hasInvite(request, env) {
  const token = env.TRIAL_INVITE;
  return !!token && (request.headers.get("Cookie") || "").split(";").some(s => s.trim() === "__Host-yue-trial=" + token);
}
async function bytesUpTo(request, max) {
  if (Number(request.headers.get("Content-Length")) > max || !request.body) return null;
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  for (;;) {
    const {value, done} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
async function chat(request, url, env) {
  if (!hasInvite(request, env) || request.headers.get("Origin") !== url.origin) return reply(403);
  if (request.method !== "POST") return reply(405);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return reply(415);
  if (!env.DEEPSEEK_API_KEY) return reply(503);
  const bytes = await bytesUpTo(request, 256 * 1024);
  if (!bytes) return reply(413);
  let data;
  try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch {return reply(400);}
  if (!data || !Object.hasOwn(limits, data.task) || !Number.isInteger(data.maxTokens)
    || data.maxTokens < 1 || !data.material || typeof data.material !== "object" || Array.isArray(data.material)) return reply(400);
  const day = new Date(Date.now() + 8*3600_000).toISOString().slice(0, 10);
  const quota = Number(env.DAILY_CALL_LIMIT) || 1500;
  const count = await env.DB.prepare("INSERT INTO daily_calls(day,calls) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET calls=calls+1 WHERE calls<?").bind(day,quota).run();
  if (!count.meta.changes) return reply(429, '{"error":"daily_limit"}', {"Content-Type":"application/json"});
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 60000);
  let response;
  try {
    response = await fetch("https://api.deepseek.com/chat/completions", {
      method:"POST", redirect:"manual", signal:controller.signal,
      headers:{Authorization:"Bearer " + env.DEEPSEEK_API_KEY, "Content-Type":"application/json"},
      body:JSON.stringify({model:"deepseek-flash", thinking:{type:"disabled"}, response_format:{type:"json_object"},
        max_tokens:Math.min(data.maxTokens, limits[data.task]), messages:[
          {role:"system",content:prompts[data.task]}, {role:"user",content:JSON.stringify(data.material)}
        ]})
    });
  } catch {
    console.warn(controller.signal.aborted ? "Dictionary AI timeout" : "Dictionary AI connection failed");
    return reply(502);
  } finally {clearTimeout(timer);}
  if (!response.ok) {
    console.warn("Dictionary AI provider returned HTTP " + response.status);
    return reply(response.status >= 400 ? response.status : 502);
  }
  return reply(200, response.body, {"Content-Type":"application/json"});
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (env.TRIAL_INVITE && path === "/i/" + env.TRIAL_INVITE && request.method === "GET")
        return reply(303, null, {Location:"/", "Set-Cookie":"__Host-yue-trial=" + env.TRIAL_INVITE + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000"});
      if (path === "/api/chat") return await chat(request,url,env);
      if (path === "/robots.txt") return reply(200,"User-agent: *\nDisallow: /\n",{"Content-Type":"text/plain"});
      if (!hasInvite(request,env)) return path === "/" ? reply(200,welcome,{"Content-Type":"text/html; charset=utf-8"}) : reply(403);
      if (!["GET","HEAD"].includes(request.method)) return reply(405);
      const file=await env.ASSETS.fetch(request);
      const headers=new Headers(file.headers);
      for (const [name,value] of Object.entries(defaultHeaders)) headers.set(name,value);
      return new Response(file.body,{status:file.status,headers});
    } catch {return reply(502);}
  }
};
