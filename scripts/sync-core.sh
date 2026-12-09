#!/bin/sh
# Ortak paketin asıl kopyası bu repodadır (packages/core). Mobil repo (savoop_mobile) kendi kopyasını taşır.
# Değişiklikten sonra çalıştır: kopyalar, sonra mobil repoda ayrıca commit edilir.
# Kullanım: scripts/sync-core.sh [mobil klasörü]  (varsayılan: ../mobile)
set -e
cd "$(dirname "$0")/.."
DEST="${1:-../mobile}/packages/core"
mkdir -p "$DEST"
rsync -a --delete --exclude node_modules packages/core/ "$DEST/"
echo "packages/core → $DEST kopyalandı"
node scripts/i18n-report.mts
