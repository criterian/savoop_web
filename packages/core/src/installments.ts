/** Toplam tutarı taksitlere böler; kuruş farkı ilk taksite eklenir (1.000 / 3 → 333,34 + 333,33 + 333,33). */
export function splitInstallments(total: number, count: number): number[] {
  if (count < 1) throw new Error('taksit sayısı en az 1 olmalı');
  const cents = Math.round(total * 100);
  const base = Math.floor(cents / count);
  return Array.from({ length: count }, (_, i) => (i === 0 ? cents - base * (count - 1) : base) / 100);
}

/** Asgari ödeme oranı: kart > bütçe ayarı > ülke varsayılanı > %40 */
export function effectiveMinPaymentRate(card?: number | null, budget?: number | null, country?: number | null): number {
  return card ?? budget ?? country ?? 0.4;
}
