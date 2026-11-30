// scenario.sql'i gerçek Supabase sunucusunda çalıştırır ve sonunda her şeyi geri alır (veri bırakmaz).
// Kullanım: node tests/remote.mjs   (supabase/.env içinde SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekir)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(readFileSync(path.join(dir, '../.env'), 'utf8').split('\n')
  .filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));

let sql = readFileSync(path.join(dir, 'scenario.sql'), 'utf8')
  .split('\n').filter((l) => !l.startsWith('\\')).join('\n')
  .replace(/insert into auth\.users values/g, 'insert into auth.users (id) values')
  .replace(/^select '/gm, "insert into _results select '");

sql = `create temp table _results (t text, ok boolean);
grant all on _results to public;
${sql}
do $$ begin raise exception 'SAVOOP_RESULTS%', (select json_agg(r) from _results r); end $$;`;

const res = await fetch(`${env.SUPABASE_URL}/pg/query`, {
  method: 'POST',
  headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: sql }),
});
const body = await res.text();
let msg = '';
try { msg = JSON.parse(body).message ?? ''; } catch {}
if (!msg.startsWith('SAVOOP_RESULTS')) { console.error('beklenmeyen yanıt:', res.status, body.slice(0, 800)); process.exit(1); }
const results = JSON.parse(msg.slice('SAVOOP_RESULTS'.length));
let failed = 0;
for (const r of results) { console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.t}`); if (!r.ok) failed++; }
console.log(failed ? `${failed} test FAILED` : `all ${results.length} tests passed (değişiklikler geri alındı)`);
process.exit(failed ? 1 : 0);
