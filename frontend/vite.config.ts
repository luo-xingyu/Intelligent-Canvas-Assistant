import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "^/(api|file|zip|export|sample|health|static|campus-media)(/|$)":
        "http://127.0.0.1:5178",
    },
  },
  build: {
    outDir: "../static/dist",
    emptyOutDir: true,
    target: "es2020",
    rollupOptions: {
      output: {
        onlyExplicitManualChunks: true,
        manualChunks(id) {
          if (/node_modules\/antd\/es\/(table|upload)\//.test(id))
            return "data-views";
          if (/node_modules\/(rc-picker)\//.test(id)) return "data-controls";
          if (id.includes("node_modules/katex/")) return "formula";
          if (id.includes("node_modules/highlight.js/")) return "highlight";
          if (
            /node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(
              id,
            )
          )
            return "framework";
          if (/node_modules\/(rc-|@rc-component|@ant-design)/.test(id))
            return "controls";
          if (id.includes("node_modules/antd/")) return "antd";
        },
      },
    },
  },
});
