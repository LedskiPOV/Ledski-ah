import { api, runChecks } from "./auctions";
import { auth } from "./auth";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/auth/")) return auth(request, env);
    if (pathname.startsWith("/api/")) return api(request, env);
    return new Response("Not found", { status: 404 });
  },
  async scheduled(_controller, env) {
    await runChecks(env);
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?")
      .bind(Date.now()).run();
  },
} satisfies ExportedHandler<Cloudflare.Env>;
