import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Download, ExternalLink, FileText, FolderOpen, LogIn, ShieldCheck } from "lucide-react";
import { FirePageHeader, FirePageShell } from "@/components/branding/FirePageShell";
import { PortfolioPdfViewer } from "@/components/portfolio/PortfolioPdfViewer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const portfolioDocuments = [
  {
    id: "platform",
    title: "PLATAFORMA FIRE 360",
    tabLabel: "Plataforma FIRE 360",
    description: "Conheça a plataforma de gestão contínua da segurança contra incêndio e seus recursos para inspeções, rastreabilidade e acompanhamento técnico.",
    href: "/downloads/plataforma-fire-360.pdf",
    fileName: "PLATAFORMA FIRE 360.pdf",
    fileSize: "1,8 MB",
    pages: 13,
  },
  {
    id: "company",
    title: "Portfólio Fire Tetraedro 2026",
    tabLabel: "Fire Tetraedro 2026",
    description: "Acesse a apresentação institucional da Fire Tetraedro e conheça suas soluções, serviços e capacidades técnicas.",
    href: "/downloads/portfolio-fire-tetraedro-2026.pdf",
    fileName: "Portfólio Fire Tetraedro 2026.pdf",
    fileSize: "40,3 MB",
    pages: 10,
  },
];

const PublicPortfolio = () => {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Portfólio | FIRE 360";
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <FirePageShell containerClassName="py-4 md:py-8">
      <FirePageHeader
        icon={FolderOpen}
        eyebrow="materiais oficiais"
        title="Portfólio Fire Tetraedro"
        description="Visualize as apresentações oficiais da FIRE 360 e da Fire Tetraedro ou baixe os PDFs completos."
        className="[&_.fire-app-stats]:grid-cols-2"
        actions={<>
          <Button variant="outline" size="lg" asChild><Link to="/">Conhecer o FIRE 360</Link></Button>
          <Button size="lg" asChild><Link to="/auth"><LogIn className="mr-2 h-4 w-4" />Acessar plataforma</Link></Button>
        </>}
        stats={[{ value: "2", label: "materiais disponíveis" }, { value: "PDF", label: "visualização e download" }]}
      />

      <section className="mx-auto max-w-6xl space-y-5" aria-labelledby="portfolio-documents-title">
        <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="portfolio-documents-title" className="fire-display text-2xl font-bold tracking-[-0.03em] text-slate-950">Explore nossas apresentações</h2>
            <p className="mt-2 text-base leading-6 text-muted-foreground">Selecione a aba do documento que deseja visualizar.</p>
          </div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-600"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" />Acesso público, sem login</div>
        </div>

        <Tabs defaultValue="platform" className="space-y-5">
          <TabsList className="grid h-auto w-full grid-cols-1 gap-2 rounded-2xl border border-slate-200 bg-slate-200/60 p-2 sm:grid-cols-2" aria-label="Apresentações disponíveis">
            {portfolioDocuments.map((document) => (
              <TabsTrigger key={document.id} value={document.id} className="gap-3 whitespace-normal rounded-xl px-4 py-4 text-base font-bold text-slate-600 data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-sm"><FileText className="h-5 w-5 shrink-0" />{document.tabLabel}</TabsTrigger>
            ))}
          </TabsList>

          {portfolioDocuments.map((document) => (
            <TabsContent key={document.id} value={document.id} className="mt-0">
              <Card className="fire-app-surface overflow-hidden border-white/70">
                <CardHeader className="gap-5 p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
                  <div className="max-w-2xl space-y-3">
                    <div className="flex flex-wrap items-center gap-3"><span className="fire-app-chip">Documento oficial</span><span className="text-sm font-medium text-muted-foreground">PDF · {document.pages} páginas · {document.fileSize}</span></div>
                    <CardTitle className="fire-display text-2xl text-slate-950">{document.title}</CardTitle>
                    <CardDescription className="text-base leading-7">{document.description}</CardDescription>
                  </div>
                  <div className="flex shrink-0 flex-col gap-3 sm:flex-row lg:flex-col">
                    <Button size="lg" asChild><a href={document.href} download={document.fileName}><Download className="mr-2 h-5 w-5" />Baixar PDF</a></Button>
                    <Button variant="outline" size="lg" asChild><a href={document.href} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-2 h-4 w-4" />Abrir em nova aba</a></Button>
                  </div>
                </CardHeader>
                <CardContent className="px-3 pb-3 sm:px-5 sm:pb-5"><PortfolioPdfViewer key={document.href} href={document.href} title={document.title} /></CardContent>
              </Card>
            </TabsContent>
          ))}
        </Tabs>

        <footer className="fire-app-note text-center text-sm leading-6 text-muted-foreground">Os downloads contêm os arquivos originais completos. O portfólio institucional tem 40,3 MB; em conexões móveis, o carregamento pode levar mais tempo.</footer>
      </section>
    </FirePageShell>
  );
};

export default PublicPortfolio;
