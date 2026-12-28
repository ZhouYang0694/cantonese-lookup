import {workerApi} from "./service.mjs";
const defaultHeaders = {"Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff", "X-Robots-Tag":"noindex, nofollow"};
const reply = (status, body = null, headers = {}) => new Response(body, {status, headers:{...defaultHeaders, ...headers}});
const welcome = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>粤语怎么说</title><body style="max-width:38rem;margin:16vh auto;padding:1.25rem;background:#fff;color:#181818;font:1rem/1.7 system-ui"><h1>粤语怎么说</h1><p>请从收到的内测链接打开词典。</p></body></html>';
function hasInvite(request, env) {
  const token = env.TRIAL_INVITE;
  return !!token && (request.headers.get("Cookie") || "").split(";").some(s => s.trim() === "__Host-yue-trial=" + token);
}
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (env.TRIAL_INVITE && path === "/i/" + env.TRIAL_INVITE && request.method === "GET")
        return reply(303, null, {Location:"/", "Set-Cookie":"__Host-yue-trial=" + env.TRIAL_INVITE + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000"});
      if (path.startsWith("/api/")) {
        if (!hasInvite(request,env)) return reply(403);
        return await workerApi(request,env,url.origin,ctx);
      }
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
