import { accountChoices, accountKindLabel, type AccountRow, type CardSummary } from "@savoop/core";

import type { SearchOption } from "@/components/search-select";

/**
 * Aranabilir hesap seçimi: hesaplar ve kredi kartları ayrı başlıklar altında, altlarında tür / para birimi
 * ya da kartın son 4 hanesi. Varsayılan hesap boş string ("") değeriyle gelir (sunucu null'u varsayılana yazar).
 */
export function accountSearchOptions(
  liquid: AccountRow[], cards: CardSummary[], opts: { cards?: boolean; baseOnly?: boolean } = { cards: true },
): SearchOption[] {
  return accountChoices(liquid, cards, opts).map((o) => {
    const card = cards.find((k) => k.id === o.value);
    const acc = liquid.find((a) => (a.is_default ? o.value === null : a.id === o.value));
    return card
      ? { value: o.value ?? "", label: o.label, group: "Kredi kartları", hint: card.last4 ? `•••• ${card.last4}` : "Kredi kartı" }
      : { value: o.value ?? "", label: o.label, group: "Hesaplar", hint: acc ? `${accountKindLabel[acc.kind]}${acc.currency !== "TRY" ? ` · ${acc.currency}` : ""}${acc.is_default ? " · varsayılan" : ""}` : undefined };
  });
}
