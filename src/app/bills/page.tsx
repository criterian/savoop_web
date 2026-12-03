import { redirect } from "next/navigation";

/** Abonelik ve faturalar artık Düzenli gelir ve giderler sayfasında */
export default async function BillsPage({ searchParams }: PageProps<"/bills">) {
  const { yeni, edit } = await searchParams;
  const q = new URLSearchParams();
  if (yeni === "abonelik" || yeni === "fatura") q.set("yeni", yeni);
  if (typeof edit === "string") q.set("edit", edit);
  redirect(`/recurring${q.size ? `?${q}` : ""}`);
}
