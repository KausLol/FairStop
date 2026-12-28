export default {
  devIndicators: false,
  async rewrites() {
    if (process.env.VERCEL) return [];
    return [
      { source: "/api/:path*", destination: "http://127.0.0.1:8010/:path*" },
    ];
  },
};
