// Public source only. No environment variables, credentials or database writes.
// Dry run by default; reviewed updates must be committed and deployed.
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CNAE_SOURCE_URL, normalizeCnaeCatalog } from "../shared/cnae-catalog.ts";

const snapshotPath = fileURLToPath(new URL("../src/data/cnae-catalog.snapshot.json", import.meta.url));

export async function syncCnaeCatalog({ apply = false, target = snapshotPath, fetcher = fetch } = {}) {
  const start = performance.now();
  const response = await fetcher(CNAE_SOURCE_URL, { signal: AbortSignal.timeout(30_000) });
  const headersMs = Math.round(performance.now() - start);
  if (!response.ok) throw new Error(`Fonte CNAE indisponível (HTTP ${response.status}); catálogo atual preservado.`);
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("A fonte não retornou JSON; catálogo atual preservado.");
  }
  const raw = await response.text();
  const rows = JSON.parse(raw);
  const audit = normalizeCnaeCatalog(rows);
  const sha256 = createHash("sha256").update(raw).digest("hex");
  let previous;
  try { previous = JSON.parse(await readFile(target, "utf8")); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  // Reject suspiciously incomplete responses instead of replacing a healthy catalog.
  if (previous && audit.options.length < normalizeCnaeCatalog(previous.rows).options.length * 0.95) {
    throw new Error("Queda superior a 5% nos códigos: revisar a fonte antes de atualizar. Catálogo preservado.");
  }
  const result = { status: response.status, headersMs, totalMs: Math.round(performance.now() - start),
    bytes: Buffer.byteLength(raw), rows: rows.length, selectable: audit.options.length,
    skippedWithoutCode: audit.skippedWithoutCode, duplicates: audit.duplicates, sha256,
    missingOccupancyCodes: audit.missingOccupancyCodes,
    changed: sha256 !== previous?.sourceSha256, apply };
  if (apply && result.changed) {
    const snapshot = { schemaVersion: 1, sourceUrl: CNAE_SOURCE_URL, fetchedAt: new Date().toISOString(),
      sourceSha256: sha256, rows };
    // Atomic replacement only after the complete response passes validation.
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: "wx" });
      await rename(temporary, target);
    } finally { await rm(temporary, { force: true }); }
  }
  return result;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply")) throw new Error("Uso: node scripts/sync-cnae-catalog.mjs [--apply]");
  console.log(JSON.stringify(await syncCnaeCatalog({ apply: args.includes("--apply") }), null, 2));
}
