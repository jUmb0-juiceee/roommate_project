export default {
  devIndicators: false,
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: "/api/:rest*",
        destination:
          (process.env.API_INTERNAL || "http://127.0.0.1:4000") + "/api/:rest*",
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:rest*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline' " +
              (process.env.NODE_ENV === "development" ? "'unsafe-eval'" : "") +
              "; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
};
