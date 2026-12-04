import { useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchCnaes, type CnaeOption } from "@/lib/cnae-catalog";
import { cn } from "@/lib/utils";

interface CnaeComboboxProps {
  value?: string;
  onSelect: (option: CnaeOption) => void;
}

export function CnaeCombobox({ value, onSelect }: CnaeComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const result = useMemo(() => searchCnaes(query), [query]);

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); setQuery(""); }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-label="CNAE"
          aria-expanded={open} className="w-full justify-between">
          {value || "Selecione o CNAE..."}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(480px,calc(100vw-2rem))] p-0" align="start">
        <Command shouldFilter={false} label="Buscar CNAE">
          <CommandInput aria-label="Buscar CNAE" placeholder="Buscar código ou descrição..."
            value={query} onValueChange={setQuery} />
          <CommandList>
            <CommandEmpty>Nenhum CNAE encontrado.</CommandEmpty>
            <CommandGroup>
              {result.options.map((option) => (
                <CommandItem key={option.cnae} value={option.cnae}
                  onSelect={() => { onSelect(option); setOpen(false); setQuery(""); }}>
                  <Check className={cn("mr-2 h-4 w-4 shrink-0", value === option.cnae ? "opacity-100" : "opacity-0")} />
                  <span>{option.cnae} - {option.descricao}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <p role="status" className="border-t px-3 py-2 text-xs text-muted-foreground">
            {result.total > result.options.length
              ? `Exibindo ${result.options.length} de ${result.total} CNAEs. Refine a busca.`
              : `${result.total} CNAE(s) encontrado(s).`}
          </p>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
