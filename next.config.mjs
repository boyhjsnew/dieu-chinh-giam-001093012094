import { randomBytes } from "node:crypto";

const buildKey = randomBytes(32).toString("hex");

/** @type {import('next').NextConfig} */
const config = {
  serverExternalPackages: ["exceljs"],
  experimental: { cpus: 2 },
  webpack(config, { dev, isServer, nextRuntime, webpack }) {
    // Only the Node server compiler receives the per-build key.
    if (!dev && isServer && nextRuntime === "nodejs") {
      config.plugins.push(
        new webpack.DefinePlugin({
          __MINVOICE_BUILD_KEY__: JSON.stringify(buildKey),
        }),
      );
    }
    return config;
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
export default config;
