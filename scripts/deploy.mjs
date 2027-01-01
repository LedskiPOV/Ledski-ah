import { execFileSync } from "node:child_process";
import { unlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

if (process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== "main") {
  throw new Error("Only main can deploy the production Worker and database.");
}

const cli = fileURLToPath(import.meta.resolve("wrangler/bin/wrangler.js"));
function wrangler(args, capture = false) {
  return execFileSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
}

const { config, error } = ts.readConfigFile("wrangler.jsonc", ts.sys.readFile);
if (error) throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
const db = config.d1_databases.find(entry => entry.binding === "DB");
function findDatabase() {
  const databases = JSON.parse(wrangler(["d1", "list", "--json"], true));
  return databases.find(entry => entry.name === db.database_name);
}

// Remote migrations need the UUID before the first Worker deployment.
if (!db.database_id) {
  let existing = findDatabase();
  if (!existing) {
    wrangler(["d1", "create", db.database_name, "--no-update-config"]);
    existing = findDatabase();
  }
  if (!existing?.uuid) throw new Error(`Cannot resolve D1 database ${db.database_name}.`);
  db.database_id = existing.uuid;
}

// Keep relative asset and migration paths rooted beside wrangler.jsonc.
const path = `.wrangler-deploy-${process.pid}.json`;
writeFileSync(path, JSON.stringify(config), { flag: "wx" });
try {
  wrangler(["d1", "migrations", "apply", "DB", "--remote", "--config", path]);
  wrangler(["deploy", "--config", path]);
} finally {
  unlinkSync(path);
}
