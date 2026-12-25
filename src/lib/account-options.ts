import { accountChoices, accountKindKey, type AccountRow, type CardSummary, type Translate } from "@savoop/core";

import type { SearchOption } from "@/components/search-select";

/**
 * Aranabilir hesap seçimi: hesaplar ve kredi kartları ayrı başlıklar altında, altlarında tür / para birimi
 * ya da kartın son 4 hanesi. Varsayılan hesap boş string ("") değeriyle gelir (sunucu null'u varsayılana yazar).
 */
export function accountSearchOptions(
  liquid: AccountRow[], cards: CardSummary[], opts: { cards?: boolean; baseOnly?: boolean; currency?: string; current?: { id: string; name: string; currency: string } | null } | undefined, t: Translate,
): SearchOption[] {
  return accountChoices(liquid, cards, { cards: true, ...opts, fallbackLabel: t("accounts.bankOrCash") }).map((o) => {
    const card = cards.find((k) => k.id === o.value);
    const acc = liquid.find((a) => (a.is_default ? o.value === null : a.id === o.value));
    return card
      ? { value: o.value ?? "", label: o.label, group: t("accounts.group.cards"), hint: card.last4 ? `•••• ${card.last4}` : t("accounts.creditCard") }
      : {
          value: o.value ?? "", label: o.label, group: t("accounts.group.accounts"),
          hint: acc ? `${t(accountKindKey[acc.kind])}${acc.currency !== "TRY" ? ` · ${acc.currency}` : ""}${acc.is_default ? ` · ${t("accounts.default")}` : ""}` : undefined,
        };
  });
}
