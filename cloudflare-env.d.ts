declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    APP_ORIGIN?: string;
    DISCORD_CLIENT_ID?: string;
    DISCORD_CLIENT_SECRET?: string;
    PUSH_PUBLIC?: string;
    PUSH_PRIVATE?: string;
  }
}
