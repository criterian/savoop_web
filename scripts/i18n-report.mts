// Çeviri raporunu admin paneline yazar (admin/src/data/i18n-report.json).
// Admin ayrı bir Docker bağlamında derlendiği için ortak paketi okuyamaz; rapor buradan üretilip repoya girer.
// scripts/sync-core.sh her çalıştığında yenilenir. Elle: node scripts/i18n-report.mts
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { translationReport } from '../packages/core/src/i18n/report.ts';
import { ar } from '../packages/core/src/messages/ar.ts';
import { de } from '../packages/core/src/messages/de.ts';
import { en } from '../packages/core/src/messages/en.ts';
import { es } from '../packages/core/src/messages/es.ts';
import { fr } from '../packages/core/src/messages/fr.ts';
import { it } from '../packages/core/src/messages/it.ts';
import { pt } from '../packages/core/src/messages/pt.ts';
import { ru } from '../packages/core/src/messages/ru.ts';
import { tr } from '../packages/core/src/messages/tr.ts';
import { zh } from '../packages/core/src/messages/zh.ts';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'admin', 'src', 'data', 'i18n-report.json');
const report = translationReport(en, { tr, de, fr, it, es, pt, ru, zh, ar });
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(report, null, 1)}\n`);
console.log(`çeviri raporu → ${out}`);
