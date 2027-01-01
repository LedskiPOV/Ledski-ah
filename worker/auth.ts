const sessionCookie = "__Host-ledski-session";
const stateCookie = "__Host-ledski-oauth";
const sessionSeconds = 30 * 86400;
const tokenFormat = /^[A-Za-z0-9_-]{43}$/;
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (value: string) =>
  encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));

function cookie(request: Request, name: string) {
  const value = request.headers.get("Cookie")?.split(/;\s*/)
    .find((entry) => entry.startsWith(name + "="));
  return value?.slice(name.length + 1) || "";
}

const setCookie = (name: string, value = "", age = 0) =>
  `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;

export function loginAvailable(env: Cloudflare.Env): boolean {
  if (!env.DB || !env.APP_ORIGIN || !env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET)
    return false;
  try {
    const url = new URL(env.APP_ORIGIN);
    return url.protocol === "https:" && url.origin === env.APP_ORIGIN;
  } catch {
    return false;
  }
}

export async function currentProfile(request: Request, env: Cloudflare.Env): Promise<string> {
  const token = cookie(request, sessionCookie);
  if (!tokenFormat.test(token) || !loginAvailable(env) ||
      new URL(request.url).origin !== env.APP_ORIGIN) return "guest";
  const row = await env.DB.prepare(
    "SELECT profile FROM sessions WHERE digest = ? AND expires_at > ?",
  ).bind(await digest(token), Date.now()).first<{ profile: string }>();
  return row && /^u[0-9]{1,20}$/.test(row.profile) ? row.profile : "guest";
}

const discordAgent = "DiscordBot (https://ah.ledski.workers.dev, 1.0.0)";
// Only retain the numeric ID. OAuth tokens never leave this exchange.
async function discordProfile(env: Cloudflare.Env, code: string, verifier: string) {
  const res = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": discordAgent },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID!,
      client_secret: env.DISCORD_CLIENT_SECRET!,
      grant_type: "authorization_code",
      redirect_uri: env.APP_ORIGIN + "/auth/callback",
      code_verifier: verifier,
      code,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const data = await res.json<{ error?: string }>().catch(() => null);
    const reason = ["invalid_client", "invalid_grant", "invalid_request"].find(e => e === data?.error);
    throw Error("token-" + res.status + (reason ? "-" + reason : ""));
  }
  const { access_token } = await res.json() as { access_token?: string };
  if (!access_token || typeof access_token !== "string") throw Error();
  const user = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: "Bearer " + access_token, "User-Agent": discordAgent },
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!user.ok) throw Error("profile-" + user.status);
  const { id } = await user.json() as { id?: string };
  if (typeof id !== "string" || !/^[0-9]{1,20}$/.test(id)) throw Error();
  return "u" + id;
}

export async function auth(request: Request, env: Cloudflare.Env): Promise<Response> {
  const { origin, pathname, searchParams } = new URL(request.url);
  const headers = new Headers({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  const redirect = (to: string) => {
    headers.set("Location", to);
    return new Response(null, { status: 303, headers });
  };
  const fail = (status: number, reference = "") => {
    headers.set("Content-Type", "text/html; charset=utf-8");
    return new Response(
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Ledski Auction House</title>' +
      '<p>Couldn’t complete this account request. Please try again.</p>' +
      (reference ? '<p>Reference ' + reference + '</p>' : '') +
      '<a href="/">Return to Ledski Auction House</a>',
      { status, headers },
    );
  };
  if (!loginAvailable(env)) return fail(503);
  if (origin !== env.APP_ORIGIN) return fail(403);
  const db = env.DB;
  const previous = cookie(request, sessionCookie);
  let stage = "session";
  try {
    if (pathname === "/auth/logout") {
      if (request.method !== "POST") return fail(405);
      if (request.headers.get("Origin") !== origin) return fail(403);
      if (tokenFormat.test(previous))
        await db.prepare("DELETE FROM sessions WHERE digest = ?").bind(await digest(previous)).run();
      headers.append("Set-Cookie", setCookie(sessionCookie));
      headers.append("Set-Cookie", setCookie(stateCookie));
      return redirect("/");
    }
    if (request.method !== "GET") return fail(405);
    if (pathname === "/auth/login") {
      const state = random(), verifier = random();
      const params = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID!,
        redirect_uri: origin + "/auth/callback",
        response_type: "code",
        scope: "identify",
        state,
        code_challenge: await digest(verifier),
        code_challenge_method: "S256",
      });
      headers.append("Set-Cookie", setCookie(stateCookie, state + "." + verifier, 600));
      return redirect("https://discord.com/oauth2/authorize?" + params);
    }
    if (pathname !== "/auth/callback") return fail(404);
    const [state, verifier] = cookie(request, stateCookie).split(".");
    headers.append("Set-Cookie", setCookie(stateCookie));
    if (!tokenFormat.test(state) || !tokenFormat.test(verifier) ||
        searchParams.get("state") !== state ||
        (searchParams.has("iss") && searchParams.get("iss") !== "https://discord.com"))
      return fail(400);
    if (searchParams.has("error")) return redirect("/");
    const code = searchParams.get("code");
    if (!code) return fail(400);
    stage = "provider";
    const profile = await discordProfile(env, code, verifier);
    stage = "storage";
    const token = random();
    const now = Date.now();
    await db.batch([
      db.prepare("DELETE FROM sessions WHERE digest = ?").bind(await digest(previous)),
      db.prepare("INSERT INTO sessions(digest,profile,expires_at) VALUES(?,?,?)")
        .bind(await digest(token), profile, now + sessionSeconds * 1000),
    ]);
    headers.append("Set-Cookie", setCookie(sessionCookie, token, sessionSeconds));
    return redirect("/");
  } catch (error) {
    // Never display provider responses, credentials or exception details.
    const known = error instanceof Error && /^(token|profile)-\d{3}(-invalid_(client|grant|request))?$/.test(error.message);
    return fail(503, known ? error.message : stage);
  }
}
