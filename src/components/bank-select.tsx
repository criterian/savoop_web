"use client";

import { detectBank, type Bank } from "@savoop/core";

import { SearchSelect } from "@/components/search-select";
import { useI18n } from "@/i18n/client";

/** Banka seçimi; boş değer "otomatik" (IBAN'dan ya da addan bulunan banka) */
export function BankSelect({ name, banks, value, onChange, accountName, iban }: {
  name: string; banks: Bank[]; value: string; onChange: (code: string) => void; accountName: string; iban?: string;
}) {
  const { t } = useI18n();
  if (!banks.length) return null;
  const auto = detectBank(banks, { name: accountName, iban });
  const options = [
    { value: "", label: auto ? t("bank.auto", { name: auto.name }) : t("bank.autoNone") },
    ...banks.map((b) => ({ value: b.code, label: b.name })),
  ];
  return (
    <SearchSelect name={name} label={t("bank.label")} value={value} options={options} onChange={onChange}
      hint={t("bank.hint")} searchPlaceholder={t("bank.search")} />
  );
}
