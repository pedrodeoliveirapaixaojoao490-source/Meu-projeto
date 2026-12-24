import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // o Socket.IO usa dependências opcionais nativas: fica fora do bundle
  serverExternalPackages: ["socket.io"],
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/tex/:f*", headers: [{ key: "cache-control", value: "public, max-age=604800" }] },
      { source: "/images/:f*", headers: [{ key: "cache-control", value: "public, max-age=604800" }] },
    ];
  },
};

export default nextConfig;
