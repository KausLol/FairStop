export default {
  devIndicators: false,
  // Deliver React's development data with the page so hydration can finish
  // even when the browser cannot connect to the hot-reload WebSocket.
  experimental: { reactDebugChannel: false },
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  async rewrites() {
    if (process.env.VERCEL) return [];
    return [
      { source: "/api/:path*", destination: "http://127.0.0.1:8010/:path*" },
    ];
  },
};
