/** Ortak bütçeler arasında seçim: sunucu requireBudget bu çerezi okur */
export function chooseBudget(id: string) {
  document.cookie = `savoop-budget=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
}
