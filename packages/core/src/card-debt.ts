/** Kart borcunun dökümü ve taksitlerin karta girilen borcun içinde olup olmadığı */
import type { ISODate } from './dates.ts';

export interface CardDebt {
  /** gelecek taksitler dahil toplam borç */
  debt: number;
  /** borcun kesilmemiş ekstrelerdeki taksit kısmı */
  installments: number;
  /** karta elle girilen, açık ekstreye yazılan borç; girilmediyse null */
  entered: number | null;
  enteredOn: ISODate | null;
  /** girilen borcun içinde olduğu işaretlenen taksitler */
  included: number;
}

/** Kartta gösterilecek borç dökümü; borç yoksa null. over: işaretlenen taksitler girilen borçtan ne kadar fazla */
export function cardDebtSplit(d: CardDebt | undefined): { total: number; installments: number; other: number; over: number } | null {
  if (!d || d.debt <= 0) return null;
  const cents = (n: number) => Math.round(n * 100);
  return {
    total: d.debt, installments: d.installments, other: (cents(d.debt) - cents(d.installments)) / 100,
    over: d.entered == null ? 0 : Math.max(cents(d.included) - cents(d.entered), 0) / 100,
  };
}

/**
 * Taksit formunda "girdiğim borcun içinde" seçeneği: karta borç girildiyse ve alışveriş borcun girildiği güne kadarsa
 * (ya da devam eden taksitse) sorulur. Kullanıcı dokunmadıysa borçtan önceki alışverişte açık gelir.
 */
export function cardDebtChoice(
  f: { timing: 'new' | 'ongoing'; inCardDebt: boolean | null }, purchaseDate: ISODate | null, debt: CardDebt | undefined,
): { ask: boolean; on: boolean } {
  const ongoing = f.timing === 'ongoing';
  const entered = debt?.entered != null && debt.enteredOn != null;
  const ask = f.inCardDebt === true || (entered && (ongoing || (purchaseDate != null && purchaseDate <= debt.enteredOn!)));
  // Devam eden taksit borç girilmemiş (ya da bilgisi gelmemiş) kartta da içinde sayılır: borç sonradan girilince iki kez sayılmaz
  const auto = ongoing || (entered && purchaseDate != null && purchaseDate < debt.enteredOn!);
  return { ask, on: f.inCardDebt ?? auto };
}
