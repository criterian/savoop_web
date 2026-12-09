/**
 * Admin oturum çerezleri kullanıcı uygulamasınınkinden ayrı bir adla tutulur:
 * aynı tarayıcıda iki uygulama açıkken oturumlar birbirine karışmaz.
 */
export const cookieOptions = {
  name: "savoop-admin",
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
};
