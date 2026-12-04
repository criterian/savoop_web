#!/usr/bin/env node
// Apple ile giriş (web ve Android) için Supabase'e verilen gizli anahtarı (JWT) üretir.
// Apple bu anahtarı en çok 6 ay geçerli kabul eder; süresi dolmadan yeniden üretip sunucuya koymak gerekir.
//
// Kullanım:
//   node scripts/apple-client-secret.mjs --team ABCDE12345 --key-id XYZ987WVUT --client-id com.gacara.savoop.web --p8 ~/Downloads/AuthKey_XYZ987WVUT.p8
//
// --team       Apple Developer hesabının Team ID'si (Membership sayfasında)
// --key-id     "Sign in with Apple" yetkili anahtarın Key ID'si
// --client-id  Web için oluşturulan Services ID (ör. com.gacara.savoop.web)
// --p8         Apple'dan indirilen .p8 dosyasının yolu (depoya koyma)
//
// Çıktı yalnızca JWT'dir; ekrana yazılır, hiçbir yere kaydedilmez.
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
);
for (const k of ['team', 'key-id', 'client-id', 'p8']) {
  if (!args[k]) {
    console.error(`Eksik: --${k}\nÖrnek: node scripts/apple-client-secret.mjs --team ABCDE12345 --key-id XYZ987WVUT --client-id com.gacara.savoop.web --p8 ~/Downloads/AuthKey_XYZ987WVUT.p8`);
    process.exit(1);
  }
}

const b64url = (buf) => Buffer.from(buf).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const days = 180; // Apple'ın izin verdiği en uzun süre (6 ay)
const header = { alg: 'ES256', kid: args['key-id'], typ: 'JWT' };
const payload = { iss: args.team, iat: now, exp: now + days * 86400, aud: 'https://appleid.apple.com', sub: args['client-id'] };

const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
const key = createPrivateKey(readFileSync(args.p8.replace(/^~/, homedir()), 'utf8'));
const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });

console.log(`${input}.${b64url(signature)}`);
console.error(`\nGeçerlilik: ${new Date((now + days * 86400) * 1000).toLocaleDateString('tr-TR')} tarihine kadar. Bu tarihten önce yeniden üret.`);
