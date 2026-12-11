// Catalog audit of the reset database: RLS, policies, SECURITY DEFINER hygiene, grants, FK indexes.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { readFileSync } from "node:fs";

const db = new PGlite({ extensions: { pgcrypto }, loadDataDir: new Blob([readFileSync(new URL("./snapshot.tar.gz", import.meta.url))]) });
const q = async (title, sql) => {
  const r = await db.query(sql);
  console.log(`\n## ${title} (${r.rows.length})`);
  for (const row of r.rows) console.log("  ", Object.values(row).join(" | "));
};

await q("public tables WITHOUT RLS", `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity order by 1`);

await q("tables with RLS but NO policy (fine if RPC-only)", `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r' and c.relrowsecurity and not exists (select 1 from pg_policy p where p.polrelid=c.oid) order by 1`);

await q("policies open to anon/public or with a literal true", `select tablename, policyname, roles::text, cmd, coalesce(qual,'') , coalesce(with_check,'')
  from pg_policies where schemaname in ('public','storage','realtime') and ('anon' = any(roles) or 'public' = any(roles) or qual = 'true' or with_check = 'true') order by 1,2`);

await q("SECURITY DEFINER functions without search_path=''", `select p.oid::regprocedure, coalesce(array_to_string(p.proconfig, ','),'<none>')
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosecdef
  and not coalesce(p.proconfig @> array['search_path=""'], false) and not coalesce(p.proconfig @> array['search_path='], false) order by 1`);

await q("public functions anon or PUBLIC can execute", `select p.oid::regprocedure, p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prokind='f' and (has_function_privilege('anon', p.oid, 'execute'))
  and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') order by 1`);

await q("SECURITY DEFINER functions with NO auth.uid()/staff check in body (review)", `select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')
  and p.prosrc !~* '(auth\\.uid\\(\\)|require_staff|is_staff|staff_sees|require_admin)' and p.prorettype <> 'trigger'::regtype order by 1`);

await q("table privileges granted to anon (with RLS this is only a 2nd line)", `select table_name, string_agg(privilege_type, ',') from information_schema.role_table_grants
  where grantee='anon' and table_schema='public' group by 1 order by 1`);

await q("FK columns without a leading index", `select c.conrelid::regclass, a.attname from pg_constraint c
  join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
  where c.contype='f' and c.connamespace='public'::regnamespace and array_length(c.conkey,1)=1
  and not exists (select 1 from pg_index i where i.indrelid=c.conrelid and i.indkey[0]=c.conkey[1]) order by 1,2`);

await q("storage buckets", `select id, public, file_size_limit, allowed_mime_types::text from storage.buckets order by 1`);
await q("storage policies", `select policyname, cmd, roles::text, qual, with_check from pg_policies where schemaname='storage' order by 1`);
await q("cron jobs", `select jobname, schedule from cron.job order by 1`);
await q("functions that call messages_decrypt", `select p.oid::regprocedure from pg_proc p where p.prosrc ilike '%messages_decrypt(%' and p.proname <> 'messages_decrypt' order by 1`);
await q("functions referencing raise notice/log with body text (review)", `select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosrc ~* 'raise (notice|log|info|warning)' order by 1`);
