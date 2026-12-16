import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" lets the same build run on Firebase Hosting and inside the Android app (Capacitor).
// During dev, requests to /api are forwarded to the Express API on :4000 (cd functions && npm run dev).
export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:4000", changeOrigin: true },
    },
  },
});
