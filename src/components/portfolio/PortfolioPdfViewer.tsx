import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Button } from "@/components/ui/button";

export function PortfolioPdfViewer({ href, title }: { href: string; title: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [rendering, setRendering] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const updateWidth = () => setWidth(Math.floor(container.clientWidth));
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask | undefined;
    setPdf(null);
    setPage(1);
    setZoom(1);
    setRendering(true);
    setError(false);
    const load = async () => {
      const [{ getDocument, GlobalWorkerOptions }, worker] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
      ]);
      if (cancelled) return;
      GlobalWorkerOptions.workerSrc = worker.default;
      task = getDocument({
        url: href,
        disableAutoFetch: true,
        disableStream: true,
        rangeChunkSize: 128 * 1024,
        useWorkerFetch: false,
      });
      const document = await task.promise;
      if (!cancelled) setPdf(document);
    };
    void load().catch(() => { if (!cancelled) { setError(true); setRendering(false); } });
    return () => { cancelled = true; void task?.destroy().catch(() => undefined); };
  }, [href]);

  useEffect(() => {
    if (!pdf || width === 0) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    const surface = document.createElement("canvas");
    setRendering(true);
    const render = async () => {
      const documentPage = await pdf.getPage(page);
      if (cancelled) return;
      const original = documentPage.getViewport({ scale: 1 });
      const cssWidth = Math.max(1, Math.min(width - 32, 1040)) * zoom;
      const viewport = documentPage.getViewport({ scale: cssWidth / original.width });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      surface.width = Math.ceil(viewport.width * ratio);
      surface.height = Math.ceil(viewport.height * ratio);
      task = documentPage.render({
        canvas: surface,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      });
      await task.promise;
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      canvas.width = surface.width;
      canvas.height = surface.height;
      canvas.style.width = `${Math.ceil(viewport.width)}px`;
      canvas.style.height = `${Math.ceil(viewport.height)}px`;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas indisponivel");
      context.drawImage(surface, 0, 0);
      documentPage.cleanup();
      setRendering(false);
    };
    void render().catch(() => { if (!cancelled) { setError(true); setRendering(false); } })
      .finally(() => { surface.width = 0; surface.height = 0; });
    return () => { cancelled = true; task?.cancel(); };
  }, [pdf, page, zoom, width]);

  const busy = !pdf || rendering;
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100" data-testid="portfolio-pdf-viewer">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-3 sm:px-5" role="group" aria-label="Controles do PDF">
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label="Página anterior" disabled={busy || error || page === 1} onClick={() => setPage((current) => current - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-[8rem] text-center text-sm font-semibold text-slate-700" aria-live="polite">{pdf ? `Página ${page} de ${pdf.numPages}` : "Preparando PDF"}</span>
          <Button type="button" variant="outline" size="icon" aria-label="Próxima página" disabled={busy || error || page === pdf?.numPages} onClick={() => setPage((current) => current + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost" size="icon" aria-label="Diminuir zoom" disabled={busy || error || zoom <= 0.75} onClick={() => setZoom((current) => current - 0.25)}><ZoomOut className="h-4 w-4" /></Button>
          <span className="min-w-[3rem] text-center text-sm font-semibold text-slate-700" aria-label="Zoom atual">{Math.round(zoom * 100)}%</span>
          <Button type="button" variant="ghost" size="icon" aria-label="Aumentar zoom" disabled={busy || error || zoom >= 1.75} onClick={() => setZoom((current) => current + 0.25)}><ZoomIn className="h-4 w-4" /></Button>
        </div>
      </div>
      <div ref={containerRef} className="relative min-h-[280px] overflow-x-auto px-4 py-5 sm:min-h-[400px] sm:py-7" aria-busy={busy && !error}>
        {error ? (
          <div role="alert" className="mx-auto max-w-lg rounded-xl border bg-white p-6 text-center text-base leading-7 text-slate-700">Não foi possível carregar a visualização. Use “Abrir em nova aba” ou “Baixar PDF” para acessar o arquivo original.</div>
        ) : (
          <>
            {busy ? <div role="status" className="absolute inset-0 z-10 flex items-center justify-center gap-3 bg-slate-100/95 text-sm font-semibold text-slate-600"><Loader2 className="h-5 w-5 animate-spin text-primary" />Carregando página…</div> : null}
            <canvas ref={canvasRef} role="img" aria-label={`${title}, página ${page}${pdf ? ` de ${pdf.numPages}` : ""}`} className="mx-auto block max-w-none bg-white shadow-[0_8px_32px_rgba(7,22,47,0.12)]" />
          </>
        )}
      </div>
    </div>
  );
}
