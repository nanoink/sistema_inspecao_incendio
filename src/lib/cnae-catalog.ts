import snapshot from "@/data/cnae-catalog.snapshot.json";
import {
  createCnaeSearchIndex,
  normalizeCnaeCatalog,
  searchCnaeCatalog,
} from "../../shared/cnae-catalog";

export type { CnaeOption } from "../../shared/cnae-catalog";

// Loaded with the company forms' lazy chunk, not fetched on dropdown open.
// One normalization/index per module, shared by registration and both editors.
const catalog = normalizeCnaeCatalog(snapshot.rows);
const searchIndex = createCnaeSearchIndex(catalog.options);

export function searchCnaes(query: string) {
  return searchCnaeCatalog(searchIndex, query);
}
