import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const [, , ...files] = process.argv;
const db = new PGlite();
let failed = 0;
for (const f of files) {
  const sql = readFileSync(f, 'utf8').split('\n').filter((l) => !l.startsWith('\\')).join('\n');
  try {
    const results = await db.exec(sql);
    for (const r of results) {
      if (!r.rows || r.rows.length === 0 || !r.fields.length) continue;
      if (r.fields.length === 2 && r.fields[1].name === 'ok') {
        for (const row of r.rows) {
          console.log(`${row.ok ? 'PASS' : 'FAIL'}  ${row.t}`);
          if (!row.ok) failed++;
        }
      } else {
        console.table(r.rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString().slice(0, 10) : v]))));
      }
    }
  } catch (e) {
    console.error(`ERROR in ${f}: ${e.message}`);
    process.exit(1);
  }
}
console.log(failed ? `${failed} test FAILED` : 'all tests passed');
process.exit(failed ? 1 : 0);
