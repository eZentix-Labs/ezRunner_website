import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: /api → the ezRunner backend. The browser never talks to a restaurant backend directly.
export default defineConfig({
  plugins: [react()],
  server: { port: 5200, proxy: { "/api": { target: "http://localhost:5100", changeOrigin: false }, "/socket.io": { target: "http://localhost:5100", ws: true } } },
  preview: { port: 5200, proxy: { "/api": { target: "http://localhost:5100" } } },
});
