// Regenerates the downloadable sample workbooks in public/samples (npm run fixtures).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FIXTURES } from "./fixtures-lib";

async function main() {
  const outDir = path.join(process.cwd(), "public", "samples");
  mkdirSync(outDir, { recursive: true });
  for (const [name, build] of Object.entries(FIXTURES)) {
    writeFileSync(path.join(outDir, name), await build());
    console.log("wrote", path.join("public", "samples", name));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
