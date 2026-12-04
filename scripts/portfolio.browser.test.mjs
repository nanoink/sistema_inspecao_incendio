// Real app + real PDFs, without authenticated sessions or backend writes.
// Args: Playwright module, Chromium executable, optional origin (defaults to local preview).
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const origin = process.argv[4] || "http://127.0.0.1:4173";
const output = fs.mkdtempSync(path.join(os.tmpdir(), "fire360-portfolio-browser-"));
const hash = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const documents = [
  { tab: "Plataforma FIRE 360", title: "PLATAFORMA FIRE 360", pages: 13, href: "/downloads/plataforma-fire-360.pdf", filename: "PLATAFORMA FIRE 360.pdf" },
  { tab: "Fire Tetraedro 2026", title: "Portfólio Fire Tetraedro 2026", pages: 10, href: "/downloads/portfolio-fire-tetraedro-2026.pdf", filename: "Portfólio Fire Tetraedro 2026.pdf" },
];
const browser = await chromium.launch({ headless: true, ...(process.argv[3] ? { executablePath: process.argv[3] } : {}) });
try {
  for (const [name, viewport] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport, acceptDownloads: true });
    await context.route("**/*.supabase.co/**", (route) => route.abort());
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => { if (request.url().includes("/downloads/")) requests.push(request.url()); });
    await page.goto(origin + "/portfolio");
    await page.getByRole("heading", { name: "Portfólio Fire Tetraedro", exact: true }).waitFor();
    const viewer = page.getByTestId("portfolio-pdf-viewer");
    const ready = async () => {
      await page.waitForFunction(() => {
        const holder = document.querySelector('[data-testid="portfolio-pdf-viewer"] [aria-busy]');
        const canvas = document.querySelector('[data-testid="portfolio-pdf-viewer"] canvas');
        return holder?.getAttribute("aria-busy") === "false" && canvas?.width > 0;
      }, undefined, { timeout: 45000 });
    };
    await ready();
    assert.ok(!requests.some((url) => url.includes("portfolio-fire-tetraedro-2026.pdf")), "Large inactive PDF loaded eagerly.");
    for (let index = 0; index < documents.length; index++) {
      const doc = documents[index];
      await page.getByRole("tab", { name: doc.tab, exact: true }).click();
      await ready();
      assert.equal(await page.getByRole("tab", { name: doc.tab, exact: true }).getAttribute("aria-selected"), "true");
      await viewer.getByText(`Página 1 de ${doc.pages}`, { exact: true }).waitFor();
      const canvas = viewer.locator("canvas");
      assert.equal(await canvas.getAttribute("aria-label"), `${doc.title}, página 1 de ${doc.pages}`);
      assert.ok(await page.getByRole("button", { name: "Página anterior", exact: true }).isDisabled());
      const open = page.getByRole("link", { name: "Abrir em nova aba", exact: true });
      assert.equal(await open.getAttribute("href"), doc.href);
      assert.equal(await open.getAttribute("target"), "_blank");
      const download = page.getByRole("link", { name: "Baixar PDF", exact: true });
      assert.equal(await download.getAttribute("download"), doc.filename);
      if (name === "desktop") {
        const completed = page.waitForEvent("download");
        await download.click();
        const file = await completed;
        // CDNs may provide a Content-Disposition filename that takes priority
        // over the anchor's suggested name. Validate either name and exact bytes.
        assert.ok([doc.filename, path.posix.basename(doc.href)].includes(file.suggestedFilename()), "Unexpected PDF download name.");
        assert.equal(hash(await file.path()), hash(`public${doc.href}`), "Downloaded PDF differs from original.");
      }
      await canvas.screenshot({ path: path.join(output, `${name}-${index}-cover.png`) });
      if (name === "desktop") await page.screenshot({ path: path.join(output, `${name}-${index}-page.png`), fullPage: true });
      for (let number = 2; number <= doc.pages; number++) {
        await page.getByRole("button", { name: "Próxima página", exact: true }).click();
        await ready();
        await viewer.getByText(`Página ${number} de ${doc.pages}`, { exact: true }).waitFor();
      }
      assert.ok(await page.getByRole("button", { name: "Próxima página", exact: true }).isDisabled());
      await canvas.screenshot({ path: path.join(output, `${name}-${index}-last.png`) });
      await page.getByRole("button", { name: "Página anterior", exact: true }).click();
      await ready();
      await viewer.getByText(`Página ${doc.pages - 1} de ${doc.pages}`, { exact: true }).waitFor();
      await page.getByRole("button", { name: "Aumentar zoom", exact: true }).click();
      await ready();
      assert.equal(await page.getByLabel("Zoom atual").textContent(), "125%");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Page overflows the viewport.");
      await page.getByRole("button", { name: "Diminuir zoom", exact: true }).click();
      await ready();
      if (name === "mobile") {
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: path.join(output, `${name}-${index}-page.png`), fullPage: true });
      }
    }
    // Exercise cancellation while switching away from a document being loaded.
    await page.getByRole("tab", { name: documents[0].tab, exact: true }).click();
    await page.getByRole("tab", { name: documents[1].tab, exact: true }).click();
    await ready();
    assert.deepEqual(errors, []);
    console.log(`PASS ${name}: public QR route, both PDFs, all 23 pages, zoom, responsive layout, new-tab and original downloads.`);
    await context.close();
  }
  const failureContext = await browser.newContext();
  await failureContext.route("**/downloads/plataforma-fire-360.pdf", (route) => route.abort());
  const failurePage = await failureContext.newPage();
  await failurePage.goto(origin + "/portfolio");
  await failurePage.getByRole("alert").filter({ hasText: "Não foi possível carregar a visualização" }).waitFor();
  assert.equal(await failurePage.getByRole("link", { name: "Baixar PDF", exact: true }).getAttribute("href"), documents[0].href);
  await failureContext.close();
  console.log("PASS: graceful preview error retains direct file actions.");
  console.log("SCREENSHOTS", output);
} finally { await browser.close(); }
