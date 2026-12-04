import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { CNAE_SOURCE_URL, CNAE_RENDER_LIMIT, normalizeCnaeCatalog, createCnaeSearchIndex,
  searchCnaeCatalog } from "../shared/cnae-catalog.ts";
import { syncCnaeCatalog } from "./sync-cnae-catalog.mjs";

const snapshot = JSON.parse(await readFile(new URL("../src/data/cnae-catalog.snapshot.json", import.meta.url), "utf8"));
const catalog = normalizeCnaeCatalog(snapshot.rows);
const index = createCnaeSearchIndex(catalog.options);
const fixture = { CNAE: "0111-3/01", "OCUPAÇÃO/USO": "INDUSTRIAL", "DIVISÃO": "I-1",
  "DESCRIÇÃO": "Descrição de teste", "CARGA DE INCÊNDIO (MJ/m2)": 300 };

test("snapshot guarda origem, data e auditoria sem perder códigos válidos", () => {
  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.sourceUrl, CNAE_SOURCE_URL);
  assert.ok(Number.isFinite(Date.parse(snapshot.fetchedAt)));
  assert.match(snapshot.sourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(snapshot.rows.length, 1209);
  assert.equal(catalog.options.length, 974);
  assert.equal(catalog.skippedWithoutCode, 5);
  assert.equal(catalog.duplicates, 230);
  assert.deepEqual(catalog.missingOccupancyCodes, ["0600-0/02"]);
});

test("todos os campos técnicos selecionáveis coincidem com a primeira ocorrência da fonte", () => {
  const seen = new Set();
  const expected = snapshot.rows.filter((row) => {
    const code = String(row.CNAE).trim();
    if (!code || seen.has(code)) return false;
    seen.add(code);
    return true;
  });
  for (const [n, row] of expected.entries()) {
    const actual = catalog.options[n];
    assert.equal(actual.cnae, row.CNAE.trim());
    assert.equal(actual.ocupacao_uso, row["OCUPAÇÃO/USO"].trim());
    assert.equal(actual.divisao, row["DIVISÃO"].trim());
    assert.equal(actual.descricao, row["DESCRIÇÃO"].trim());
    assert.equal(actual.carga_incendio_mj_m2, Number(row["CARGA DE INCÊNDIO (MJ/m2)"]));
    assert.equal(actual.grupo, actual.divisao.charAt(0).toUpperCase());
  }
  assert.equal(catalog.options.find((row) => row.cnae === "8112-5/00").descricao, "Condomínios prediais");
  assert.ok(catalog.options.some((row) => row.cnae === "--"));
});

test("nunca converte falta de carga de incêndio em zero; zero explícito é válido", () => {
  for (const invalid of [null, [], {}, [null], ["texto"], [{ ...fixture, "CARGA DE INCÊNDIO (MJ/m2)": "" }],
    [{ ...fixture, "CARGA DE INCÊNDIO (MJ/m2)": null }],
    [{ ...fixture, "CARGA DE INCÊNDIO (MJ/m2)": "inválido" }],
    [{ ...fixture, "CARGA DE INCÊNDIO (MJ/m2)": -1 }]]) {
    assert.throws(() => normalizeCnaeCatalog(invalid));
  }
  assert.equal(normalizeCnaeCatalog([{ ...fixture, "CARGA DE INCÊNDIO (MJ/m2)": 0 }]).options[0].carga_incendio_mj_m2, 0);
  assert.equal(normalizeCnaeCatalog([{ ...fixture, CNAE: "0111-3/01" }]).options[0].cnae, "0111-3/01");
});

test("busca por descrição, acentos, múltiplos termos e código sem pontuação", () => {
  assert.equal(searchCnaeCatalog(index, "CONDOMINIOS prediais").options[0].cnae, "8112-5/00");
  assert.equal(searchCnaeCatalog(index, "8112500").options[0].cnae, "8112-5/00");
  assert.equal(searchCnaeCatalog(index, "8112-5/00").options[0].cnae, "8112-5/00");
  assert.equal(searchCnaeCatalog(index, "usinas compostagem").options[0].cnae, "3839-4/01");
  assert.equal(searchCnaeCatalog(index, "inexistente_!@#").total, 0);
});

test("limite de renderização não trunca o catálogo: todos os 974 códigos são pesquisáveis", () => {
  const first = searchCnaeCatalog(index, "");
  assert.equal(first.total, catalog.options.length);
  assert.equal(first.options.length, CNAE_RENDER_LIMIT);
  for (const option of catalog.options) {
    assert.ok(searchCnaeCatalog(index, option.cnae).options.some((result) => result.cnae === option.cnae), option.cnae);
  }
});

test("cadastro, edição e diálogo usam um único seletor sem chamadas externas de CNAE", async () => {
  for (const path of ["src/components/company/CompanyForm.tsx", "src/pages/EditCompanyPage.tsx", "src/components/company/EditCompanyDialog.tsx"]) {
    const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
    assert.match(source, /<CnaeCombobox/);
    assert.doesNotMatch(source, /script\.google|loadCnaeOptions|cnaeOptions\.find|OCUPAÃ/);
    // Existing persisted technical data must remain independent of the snapshot.
    if (!path.endsWith("/CompanyForm.tsx")) assert.match(source, /carga_incendio_mj_m2: (?:data|company)\.carga_incendio_mj_m2/);
  }
});

test("sincronização falha fechada: timeout, HTTP 429/500, HTML, JSON inválido ou parcial não sobrescrevem o catálogo", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "fire360-cnae-sync-"));
  const target = path.join(directory, "snapshot.json");
  const original = JSON.stringify(snapshot);
  await writeFile(target, original);
  const json = (body) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  for (const fetcher of [
    async () => { throw new Error("Timeout simulado"); },
    async () => new Response("Rate limited", { status: 429 }),
    async () => new Response("Server error", { status: 500 }),
    async () => new Response("<html>Erro</html>", { headers: { "content-type": "text/html" } }),
    async () => new Response("{", { headers: { "content-type": "application/json" } }),
    async () => json([]), async () => json([fixture]),
  ]) {
    await assert.rejects(syncCnaeCatalog({ target, apply: true, fetcher }));
    assert.equal(await readFile(target, "utf8"), original);
  }
});

test("sincronização é dry-run por padrão e substitui atomicamente somente com --apply", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "fire360-cnae-sync-"));
  const target = path.join(directory, "snapshot.json");
  const rows = structuredClone(snapshot.rows);
  rows[0]["DESCRIÇÃO"] += " (fixture)";
  const original = JSON.stringify(snapshot);
  await writeFile(target, original);
  const fetcher = async (url, options) => {
    assert.equal(url, CNAE_SOURCE_URL);
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(JSON.stringify(rows), { headers: { "content-type": "application/json" } });
  };
  assert.equal((await syncCnaeCatalog({ target, fetcher })).changed, true);
  assert.equal(await readFile(target, "utf8"), original);
  await syncCnaeCatalog({ target, fetcher, apply: true });
  const updated = await readFile(target, "utf8");
  assert.deepEqual(JSON.parse(updated).rows, rows);
  assert.equal((await syncCnaeCatalog({ target, fetcher, apply: true })).changed, false);
  assert.equal(await readFile(target, "utf8"), updated);
});
