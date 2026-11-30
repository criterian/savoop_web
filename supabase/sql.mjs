// Supabase'in SQL API'si (/pg/query) üzerinden SQL çalıştırır. Kullanım: node sql.mjs dosya.sql | node sql.mjs -e "select 1"
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const env = Object.fromEntries(readFileSync(path.join(dir, '.env'), 'utf8').split('\n')
  .filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
const args = process.argv.slice(2);
const query = args[0] === '-e' ? args[1] : args.map((f) => readFileSync(f, 'utf8')).join('\n');

const res = await fetch(`${env.SUPABASE_URL}/pg/query`, {
  method: 'POST',
  headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query }),
});
const body = await res.text();
console.log(res.status, body);
process.exit(res.ok ? 0 : 1);
