import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: /api → the ezRunner backend. The browser never talks to a restaurant backend directly.
const API = process.env.EZR_API_PROXY || "http://localhost:5100";
export default defineConfig({
  plugins: [react()],
  server: { port: 5200, proxy: { "/api": { target: API, changeOrigin: false }, "/socket.io": { target: API, ws: true } } },
  preview: { port: 5200, proxy: { "/api": { target: API } } },
});
