# Ledski Auction House

Plan WoW Forever raid supplies on your phone or computer. Compare auction prices, build a kit for your spec, plan purchases and export a shopping list to Auctionator. Guests can use the planner without an account. Optional Discord sign-in adds per-player sync, a watchlist history and Web Push.

This repository contains the standalone app. React and Vite build the interface. A single Cloudflare Worker serves that build, handles the API and checks prices at minute 30 of each hour. D1 stores the market cache, sessions and signed-in players’ lists. A static GitHub Pages deployment alone cannot run the API or scheduled checks.

## Run locally

Use Node.js 24 and npm. From the root of the repository, run

```sh
npm ci
npm run check
npm run dev
```

Open the local URL printed by Wrangler. The development command builds the client and applies migrations to a local D1 database. Restart it after editing the client. Guest mode works without Discord or push credentials. The check command runs TypeScript, the automated tests, the production build and a deployment dry run. The tests simulate market feeds, Discord and push delivery.

## Deploy from GitHub

1. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages), choose **Create application** and connect GitHub. Grant the Cloudflare GitHub app access to **LedskiPOV/Ledski-ah** only. Select that repository.
2. Use the settings below. Choose a [build token](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token) with permission to deploy Workers and edit D1 in the target account. If Cloudflare generates the token, check **My Profile → API Tokens** for **Account → D1 → Edit**.
3. Check that the D1 name `ledski-ah` is unused or belongs to this app. Choose **Save and Deploy**. Each push to `main` will run the same production command.
4. Open the reported `workers.dev` URL. Verify the market timestamp, reload a guest list and check the hourly trigger. Discord and push require the additional settings below.

| Workers Builds setting | Value |
| --- | --- |
| Worker name | `ledski-ah` |
| Production branch | `main` |
| Root directory | Repository root |
| Build variable | `NODE_VERSION` = `24` |
| Build command | Leave empty. The deploy command includes the build. |
| Deploy command | `npm run deploy` |
| Non-production branch builds | Off |

`npm run deploy` runs the checks and build, creates or reuses the named D1 database, applies pending migrations from `drizzle` and then publishes the Worker. A failed check or migration stops publication. The script uses a temporary Wrangler config for the database ID. Keep the production command out of preview builds.

For a manual release from the repository root, run `npm ci`, `npx wrangler login` and `npm run deploy` with the same Cloudflare account.

## Optional accounts and notifications

Register a [Discord developer application](https://discord.com/developers/applications). Add the exact callback URL for your deployed host, for example `https://raid.example.org/auth/callback`. No bot or guild permissions are needed. Add the following values as Worker secrets with `npx wrangler secret put NAME` and the interactive prompt. Keep all secret values out of Git and build logs.

| Binding | Value |
| --- | --- |
| `APP_ORIGIN` | Canonical HTTPS origin without a trailing slash, such as `https://raid.example.org` |
| `DISCORD_CLIENT_ID` | Discord application ID |
| `DISCORD_CLIENT_SECRET` | Discord OAuth2 client secret |
| `PUSH_PUBLIC` and `PUSH_PRIVATE` | A matching Web Push VAPID key pair for this deployment, encoded as base64url |

Sign-in appears when the three account settings are available. Discord's `identify` scope supplies the account ID. The app keeps a revocable 30-day session and discards the Discord access token after that sign-in. Each signed-in user has separate preferences for each auction house. Revision checks protect against overwriting more recent changes on other devices.

For push, configure both VAPID keys and use **Alerts → Enable notifications** on each device. Test on a phone and desktop, then check a scheduled scan. On iPhone, install the app on the Home Screen first. Check Cloudflare resource usage as the number of watchlists grows.

## Moving from an earlier site

A new deployment starts with an empty database. This repository contains no player records, device subscriptions or production keys. Browser-local lists stay at the original address. Existing hosted accounts do not link automatically to Discord. Keep the original site available until any needed lists are transferred and verified. Install the new URL and opt in to notifications again. There is no ChatGPT notification fallback in the standalone version.

## Market data

The app reads https://auctionhouse.tk.gg/data/ for hourly minimum buyouts, quantities, sales estimates and recipe products. The initial EU PvP Alliance loading snapshot is time-stamped and only used as a fallback, with stale data excluded from signals. Market values and daily means are supplied by https://umbralmarket.com/forever/developers. Keep the data links visible. The curated consumables are based on https://www.wowsims.com/forever/ with questing.wiki and Wowhead Forever supplements. Recipe cast times use the craft spell, distinct from the item-use spell. Source links in the app resolve to the spell or quest by ID. Game data and icons belong to Blizzard.

When a game patch changes items, update the checked-in catalog, icons, vendor prices and cast times together. The roleplay market mappings are inferred.

## Raid kits and purchase plans

The active spec is kept per browser. Named kits and their saved visits live with that auction house's existing preferences. Kit application tops up existing amounts unless the user chooses to replace the list. Saved shopping visits keep the selected crafts, quantities and purchase progress until the user replans or starts a new raid.

The presets in lib/kits.ts follow [WoWSims Forever at e9a5db4](https://github.com/wowsims/forever/tree/e9a5db42ee9843be35f5ce76a89b5a14b87a5e87/ui/specs) on 2027-01-01. Review the selected build settings, SIML files and build JSON before refreshing. Spec defaults and supplemental slots are identified in the editor. One stack is budgeted per distinct enchant across hands and swaps. The two five-charge oils use bottle quantities. Blasted Lands rewards are unique. Non-auctionable extras without turn-in materials are preparation notes.

The visit planner considers up to 14 days of Oslo availability. It compares up to three distinct dates and requires a minimum incremental saving per extra visit. Only repeated discounts below the snapshot price influence scheduling. Stale or missing prices suppress savings estimates. Snapshots and historical lows cannot guarantee stock or execution prices. The Auctionator 361 export targets English item names and the quantity field in Source/Search/Advanced.lua. Quest rewards use whole turn-in batches. Vendor supplies are excluded.
