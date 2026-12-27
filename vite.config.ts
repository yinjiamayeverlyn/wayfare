import { defineConfig, loadEnv } from "vite";
import tailwind from "@tailwindcss/vite";
import { mkdirSync, copyFileSync } from "node:fs";
import route from "./api/routes";
mkdirSync("public/ocr", { recursive: true });
for (const path of [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz",
  "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
])
  copyFileSync("node_modules/" + path, "public/ocr/" + path.split("/").pop());
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  process.env.ROUTES_KEY = env.ROUTES_KEY || "";
  return {
    base: "./",
    plugins: [
      tailwind(),
      {
        name: "directions",
        configureServer(server) {
          server.middlewares.use("/api/routes", async (req, res) => {
            let body = "";
            for await (const part of req) {
              body += part;
              if (body.length > 8192) {
                res.end();
                return;
              }
            }
            res.setHeader("Content-Type", "application/json");
            try {
              await route(
                { method: req.method, body: JSON.parse(body || "{}") },
                { json: (x: unknown) => res.end(JSON.stringify(x)) },
              );
            } catch {
              res.end("{}");
            }
          });
        },
      },
    ],
  };
});
