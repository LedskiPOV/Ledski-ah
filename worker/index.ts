import { api, runChecks, runReminders } from "./auctions";
import { auth } from "./auth";

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/auth/")) return auth(request, env);
    if (pathname.startsWith("/api/")) return api(request, env, ctx);
    return new Response("Not found", { status: 404 });
  },
  async scheduled(controller, env) {
    const reminders = runReminders(env);
    if (new Date(controller.scheduledTime).getUTCMinutes() === 30) {
      await Promise.all([
        reminders,
        runChecks(env),
        env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?")
          .bind(Date.now())
          .run(),
      ]);
    } else await reminders;
  },
} satisfies ExportedHandler<Cloudflare.Env>;
