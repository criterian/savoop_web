import { addDays, type ISODate, type TransactionListRow } from "@savoop/core";

/** İşlemin düzenlendiği adres; transfer, kart ödemesi ve 45 günden eski düzenli kayıtta yok */
export function transactionEditHref(r: TransactionListRow, today: ISODate): string | null {
  if (r.kind === "transfer" || r.kind === "card_payment") return null;
  if (!r.recurring_kind) return `/spending?edit=${r.id}&gun=${r.occurred_on}#duzenle`;
  // Düzenli kayıt kendi sekmesinde düzenlenir; orada son 45 gün listelenir
  return r.occurred_on >= addDays(today, -45) ? `${r.recurring_kind === "income" ? "/income" : "/recurring"}?g=hareket` : null;
}
