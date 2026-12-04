// Real company forms, local read-only fixtures. No accounts, company writes or emails.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const fixture = { id: "fixture", razao_social: "Empresa de teste", cnpj: "12345678000190", responsavel: "Responsável de teste",
  telefone: "91999999999", email: "test@example.invalid", area_m2: 100, numero_ocupantes: 20, altura_tipo: "I",
  cnae: "8112-5/00", grupo: "Z", divisao: "Z-9", ocupacao_uso: "Ocupação histórica",
  descricao: "Descrição histórica preservada", carga_incendio_mj_m2: 987, grau_risco: "alto" };
const bundle = await build({
  stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';
    import {MemoryRouter,Routes,Route} from 'react-router-dom';
    import {CompanyForm} from './src/components/company/CompanyForm';
    import EditCompanyPage from './src/pages/EditCompanyPage';
    import {EditCompanyDialog} from './src/components/company/EditCompanyDialog';
    const mode=new URLSearchParams(location.search).get('mode');
    const element=mode==='create'?<CompanyForm/>:mode==='dialog'?<EditCompanyDialog company={${JSON.stringify(fixture)}} open onOpenChange={()=>{}} onSuccess={()=>{}}/>:<EditCompanyPage/>;
    createRoot(document.getElementById('root')).render(<MemoryRouter initialEntries={['/empresas/fixture/editar']}><Routes><Route path='/empresas/:id/editar' element={element}/></Routes></MemoryRouter>);`,
    loader: "tsx", resolveDir: process.cwd() },
  bundle: true, write: false, platform: "browser", format: "esm", jsx: "automatic",
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
  loader: { ".png": "dataurl", ".svg": "dataurl" },
  define: { "process.env.NODE_ENV": '"test"', "import.meta.env": '{"VITE_SUPABASE_URL":"https://example.invalid","VITE_SUPABASE_PUBLISHABLE_KEY":"fixture"}' },
  plugins: [{ name: "read-only-company-fixtures", setup(builder) {
    builder.onResolve({ filter: /(?:integrations[/\\]supabase[/\\]client|hooks[/\\]useAuth|hooks[/\\]use-toast|CompanyMembersManager)(?:\.tsx?)?$/ },
      (args) => ({ path: args.path, namespace: "fixtures" }));
    builder.onLoad({ filter: /.*/, namespace: "fixtures" }, (args) => ({ loader: "js", contents:
      args.path.includes("CompanyMembersManager") ? "export const CompanyMembersManager=()=>null;" :
      args.path.includes("useAuth") ? "export const useAuth=()=>({isSystemAdmin:true,user:{id:'fixture'}});" :
      args.path.includes("use-toast") ? "const toast=()=>{};export const useToast=()=>({toast});" : `
        window.__writes=[];
        const deny=()=>{window.__writes.push('blocked');throw Error('No database writes allowed in this test');};
        export const supabase={functions:{invoke:deny},from(table){const data=table==='empresa'?${JSON.stringify(fixture)}:[{tipo:'I',denominacao:'Térrea',h_min_m:0,h_max_m:0}];
          const result={data,error:null};const q={select:()=>q,eq:()=>q,order:()=>q,maybeSingle:async()=>result,
            then:(resolve,reject)=>Promise.resolve(result).then(resolve,reject),update:deny,insert:deny,delete:deny,upsert:deny};return q;}};
      ` }));
  } }],
});
const assetDirectory = new URL("../dist/assets/", import.meta.url);
const cssName = (await readdir(assetDirectory)).find((file) => /^index-.*\.css$/.test(file));
assert.ok(cssName, "Run npm run build before the browser test");
const css = await readFile(new URL(cssName, assetDirectory));
const server = createServer((request, response) => {
  const route = request.url.split("?")[0];
  response.setHeader("Content-Type", route === "/test.js" ? "text/javascript" : route === "/test.css" ? "text/css" : "text/html; charset=utf-8");
  response.end(route === "/test.js" ? bundle.outputFiles[0].text : route === "/test.css" ? css :
    '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/test.css"></head><body><div id="root"></div><script type="module" src="/test.js"></script></body></html>');
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const output = await mkdtemp(path.join(tmpdir(), "fire360-cnae-browser-"));
let browser;
const timings = [];
try {
  browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}) });
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
    for (const mode of ["create", "edit", "dialog"]) {
      console.log(`Testing ${mode} at ${viewport.width}px`);
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      const errors = [];
      const external = [];
      page.on("pageerror", (error) => { errors.push(error.message); console.error(error.message); });
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.hostname === "127.0.0.1") return route.continue();
        external.push(url.host);
        // All external services unavailable, including any would-be Google 429.
        await route.fulfill({ status: 429, body: "External service unavailable" });
      });
      await page.goto(`http://127.0.0.1:${server.address().port}/?mode=${mode}`);
      const trigger = page.getByRole("combobox", { name: "CNAE", exact: true });
      const results = page.locator("[cmdk-list]").getByRole("option");
      await trigger.waitFor().catch(async (error) => {
        console.error((await page.locator("body").innerText()).slice(0, 1500));
        await page.screenshot({ path: path.join(output, `failure-${mode}-${viewport.width}.png`) });
        throw error;
      });
      const field = (label) => page.locator("div.space-y-2").filter({ has: page.locator("label").filter({ hasText: label }) }).locator("input").first();
      if (mode !== "create") {
        assert.equal(await field(/^Descri/).inputValue(), fixture.descricao);
        assert.equal(await field(/^Carga/).inputValue(), String(fixture.carga_incendio_mj_m2));
      }
      const started = performance.now();
      await trigger.click();
      await results.first().waitFor();
      const openMs = Math.round(performance.now() - started);
      assert.equal(await results.count(), 80);
      await page.getByRole("status").filter({ hasText: "Exibindo 80 de 974" }).waitFor();
      if (mode !== "create") assert.equal(await field(/^Descri/).inputValue(), fixture.descricao);

      const search = page.getByRole("combobox", { name: "Buscar CNAE", exact: true });
      await search.fill("nao_existe_!@#");
      await page.getByText("Nenhum CNAE encontrado.", { exact: true }).waitFor();
      assert.equal(await results.count(), 0);

      // Last source row is accessible even though only 80 rows are mounted.
      await search.fill("3839401");
      await results.filter({ hasText: /3839-4\/01.*Usinas de compostagem/ }).click();
      assert.equal(await field(/^Descri/).inputValue(), "Usinas de compostagem");
      assert.equal(await field(/^Carga/).inputValue(), "200");
      assert.equal(await field(/^Grupo$/).inputValue(), "M");
      assert.equal(await field(/^Divis/).inputValue(), "M-5");

      await trigger.click();
      assert.equal(await search.inputValue(), "");
      await search.fill("CONDOMINIOS prediais");
      await results.filter({ hasText: /8112-5\/00.*Condomínios prediais/ }).waitFor();
      // Keyboard selection must work as well as touch/mouse selection.
      await search.press("ArrowDown");
      await search.press("Enter");
      await results.first().waitFor({ state: "detached" });
      assert.equal(await field(/^Descri/).inputValue(), "Condomínios prediais");
      assert.equal(await field(/^Carga/).inputValue(), "300");
      assert.equal(await field(/^Divis/).inputValue(), "A-2");
      assert.equal(await field(/^Ocupa/).inputValue(), "RESIDENCIAL");

      // Selection still works offline once the company screen is loaded.
      await context.setOffline(true);
      const offlineStart = performance.now();
      await trigger.click();
      await search.fill("3839-4/01");
      await results.filter({ hasText: /3839-4\/01/ }).waitFor();
      const offlineSearchMs = Math.round(performance.now() - offlineStart);
      const bounds = await page.locator("[data-radix-popper-content-wrapper]").boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= viewport.width + 1, "Dropdown fits viewport");
      await page.screenshot({ path: path.join(output, `${mode}-${viewport.width}.png`), animations: "disabled" });
      await search.press("Escape");
      assert.deepEqual(await page.evaluate(() => window.__writes), []);
      assert.deepEqual(external.filter((host) => !["fonts.googleapis.com", "fonts.gstatic.com"].includes(host)), []);
      assert.deepEqual(errors, []);
      timings.push({ mode, width: viewport.width, openMs, offlineSearchMs });
      await context.close();
    }
  }
  console.log(JSON.stringify({ passed: true, timings, screenshots: output, externalCatalogCalls: 0, databaseWrites: 0 }, null, 2));
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
