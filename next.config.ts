import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker imajı için yalnızca gereken dosyalar (.next/standalone + server.js)
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Ortak paket (@savoop/core) packages/core altında; npm onu node_modules'a symlink olarak bağlar.
  transpilePackages: ["@savoop/core"],
  // Eski adres: yeni şifre sayfası /sifre'den /new-password'e taşındı
  async redirects() {
    return [
      { source: "/sifre", destination: "/new-password", permanent: true },
      { source: "/:lang/sifre", destination: "/:lang/new-password", permanent: true },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
