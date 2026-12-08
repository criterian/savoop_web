import { redirect } from "next/navigation";
import { Suspense } from "react";

/** Abonelik ve faturalar artık Gider tanımları sayfasında (eski bağlantılar için yönlendirme) */
export default function BillsPage({ searchParams }: PageProps<"/[lang]/bills">) {
  // Sorgu dizesi istek anında okunur: Suspense içinde (üretim derlemesi bunu ister)
  return (
    <Suspense>
      <ToRecurring searchParams={searchParams} />
    </Suspense>
  );
}

async function ToRecurring({ searchParams }: { searchParams: PageProps<"/[lang]/bills">["searchParams"] }) {
  const { yeni, edit } = await searchParams;
  const q = new URLSearchParams();
  if (yeni === "abonelik" || yeni === "fatura") q.set("yeni", yeni);
  if (typeof edit === "string") q.set("edit", edit);
  redirect(`/recurring${q.size ? `?${q}` : ""}`);
  return null;
}
