import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // O Cognito SDK espera `global`; mantém compatibilidade com o bundle do navegador.
  define: { global: "globalThis" },
  build: { outDir: "dist", sourcemap: false },
});
