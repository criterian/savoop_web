"use client";

import { formatIban, ibanShareText, type AccountRow } from "@savoop/core";
import { useState, useSyncExternalStore } from "react";

import { useI18n } from "@/i18n/client";

/** Hesap satırındaki IBAN: kopyala; tarayıcı destekliyorsa paylaş (telefonda paylaşım menüsü) */
export function IbanActions({ account }: { account: Pick<AccountRow, "name" | "iban" | "iban_holder"> }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  // sunucuda paylaşım yok; tarayıcıda destekleniyorsa (çoğunlukla telefon) düğme görünür
  const canShare = useSyncExternalStore(noop, () => typeof navigator.share === "function", () => false);
  if (!account.iban) return null;
  const text = ibanShareText(account, t);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(account.iban!);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // pano izni yoksa sessizce geç
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: account.name, text });
    } catch {
      // kullanıcı paylaşımı kapattı
    }
  };

  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="font-mono text-xs tracking-wide text-ink" dir="ltr">{formatIban(account.iban)}</span>
      <button type="button" onClick={copy} className="text-xs font-semibold text-primary underline-offset-2 hover:underline" aria-live="polite">
        {copied ? t("accounts.ibanCopied") : t("accounts.ibanCopy")}
      </button>
      {canShare ? (
        <button type="button" onClick={share} className="text-xs font-semibold text-primary underline-offset-2 hover:underline">
          {t("accounts.ibanShare")}
        </button>
      ) : null}
    </span>
  );
}

const noop = () => () => {};
