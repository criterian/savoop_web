import type { Metadata } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { locales } from "@savoop/core";
import "../globals.css";

import { themeInitScript } from "@/components/theme-toggle";
import { I18nProvider } from "@/i18n/client";
import { loadMessages } from "@/i18n/messages";
import { getI18n, getLocale } from "@/i18n/server";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "latin-ext", "cyrillic", "greek"] });
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin", "latin-ext"] });

/** Her dil için ayrı sayfa ağacı; proxy isteği kullanıcının diline yönlendirir */
export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: "Savoop", description: t("meta.description") };
}

export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await getLocale();
  const { dir } = await getI18n();
  const messages = await loadMessages(locale);
  return (
    <html lang={locale} dir={dir} className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Seçilen temayı ilk boyamadan önce uygula */}
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full font-sans">
        <I18nProvider locale={locale} messages={messages}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
