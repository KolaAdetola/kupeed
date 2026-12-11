import { fileURLToPath } from "node:url";
// Local-only "supabase db reset": prelude + every migration in order + seed, in PGlite. Saves a snapshot for tests.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const repo = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : fileURLToPath(new URL("../..", import.meta.url));
const mig = join(repo, "supabase", "migrations");
const db = new PGlite({ extensions: { pgcrypto } });

async function run(label, sql) {
  sql = sql.replace(/create extension if not exists (pg_cron|pg_net)[^;]*;/gi, "-- stripped $1;");
  try {
    await db.exec(sql);
    console.log("ok  ", label);
  } catch (e) {
    console.log("FAIL", label, "\n   ", e.message, e.position ? `(pos ${e.position})` : "", e.where ?? "");
    if (e.position) {
      const p = Number(e.position);
      console.log("   ...", sql.slice(Math.max(0, p - 300), p + 200).replace(/\n/g, "\n    "));
    }
    process.exit(1);
  }
}

await run("prelude", readFileSync(new URL("./prelude.sql", import.meta.url), "utf8"));
for (const f of readdirSync(mig).filter((f) => f.endsWith(".sql")).sort()) {
  if (f.startsWith("20261123000000")) await run("setup_vault_keys.sql (documented manual step)", readFileSync(join(repo, "supabase", "setup_vault_keys.sql"), "utf8"));
  await run(f, readFileSync(join(mig, f), "utf8"));
}
await run("seed.sql", readFileSync(join(repo, "supabase", "seed.sql"), "utf8"));
const dump = await db.dumpDataDir("gzip");
writeFileSync(new URL("./snapshot.tar.gz", import.meta.url), Buffer.from(await dump.arrayBuffer()));
console.log("snapshot saved");
