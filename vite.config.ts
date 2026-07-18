import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri 前端:固定端口 5203(labs 端口注册;5202 已被 flash-snip 占用),不抢占则报错
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    port: 5203,
    strictPort: true,
  },
  build: {
    target: "safari15",
  },
});
