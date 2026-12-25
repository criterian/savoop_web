import type { TransactionListRow } from "@savoop/core";

/** Transfer, kart ödemesi ve düzenli kayıt İşlemler sayfasındaki panelde düzenlenir */
export const editsInPanel = (r: Pick<TransactionListRow, "kind" | "recurring_kind">) =>
  r.kind === "transfer" || r.kind === "card_payment" || !!r.recurring_kind;

/** İşlemin düzenlendiği adres; query: panel açılınca korunacak İşlemler filtresi */
export function transactionEditHref(r: TransactionListRow, query: Record<string, string> = { donem: "all" }): string {
  return editsInPanel(r) ? `/transactions?${new URLSearchParams({ ...query, duzenle: r.id }).toString()}`
    : `/spending?edit=${r.id}&gun=${r.occurred_on}#duzenle`;
}
