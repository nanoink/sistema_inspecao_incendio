// The existing technical catalog includes occupancy, division and fire load.
// An economic-activity-only catalog (e.g. IBGE) is not a drop-in replacement.
export const CNAE_SOURCE_URL =
  "https://script.google.com/macros/s/AKfycbwFuTToILsB-y5kbSkSI7u04jIoOlCOogPzUp6VSJbElZ-8u3pra5TtFRKR4J5aGvbX/exec";

export interface CnaeOption {
  cnae: string;
  grupo: string;
  ocupacao_uso: string;
  divisao: string;
  descricao: string;
  carga_incendio_mj_m2: number;
}

const text = (value: unknown) =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

export function normalizeCnaeCatalog(rows: unknown) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("O catálogo CNAE deve ser uma lista não vazia.");
  }
  const unique = new Map<string, CnaeOption>();
  let skippedWithoutCode = 0;
  let duplicates = 0;
  const missingOccupancyCodes: string[] = [];
  rows.forEach((value: unknown, index) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(`Linha CNAE ${index + 1} inválida.`);
    }
    const row = value as Record<string, unknown>;
    const cnae = text(row.CNAE ?? row.cnae);
    if (!cnae) {
      skippedWithoutCode++;
      return;
    }
    const ocupacao_uso = text(row["OCUPAÇÃO/USO"] ?? row.ocupacao_uso);
    const divisao = text(row["DIVISÃO"] ?? row.divisao);
    const descricao = text(row["DESCRIÇÃO"] ?? row.descricao);
    const rawLoad = row["CARGA DE INCÊNDIO (MJ/m2)"] ?? row.carga_incendio_mj_m2;
    const carga_incendio_mj_m2 = Number(rawLoad);
    if (!divisao || !descricao || !text(rawLoad) ||
      !Number.isFinite(carga_incendio_mj_m2) || carga_incendio_mj_m2 < 0) {
      throw new Error(`Dados técnicos incompletos ou inválidos na linha ${index + 1} (${cnae}).`);
    }
    // Preserve the first occurrence, as in the existing registration flow.
    // Choosing a different occupancy for repeated codes needs a separate review.
    if (unique.has(cnae)) {
      duplicates++;
      return;
    }
    // Keep known gaps visible in the audit; never guess a technical classification.
    if (!ocupacao_uso) missingOccupancyCodes.push(cnae);
    unique.set(cnae, {
      cnae, ocupacao_uso, divisao, descricao, carga_incendio_mj_m2,
      grupo: text(row.GRUPO ?? row.grupo) || divisao.charAt(0).toUpperCase(),
    });
  });
  if (unique.size === 0) throw new Error("O catálogo não contém nenhum CNAE selecionável.");
  return { options: [...unique.values()], skippedWithoutCode, duplicates, missingOccupancyCodes };
}

export function normalizeCnaeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export function createCnaeSearchIndex(options: readonly CnaeOption[]) {
  return options.map((option) => ({
    option,
    text: normalizeCnaeSearch(`${option.cnae} ${option.descricao} ${option.ocupacao_uso} ${option.divisao}`),
    digits: option.cnae.replace(/\D/g, ""),
  }));
}

export const CNAE_RENDER_LIMIT = 80;

export function searchCnaeCatalog(
  index: ReturnType<typeof createCnaeSearchIndex>,
  query: string,
  limit = CNAE_RENDER_LIMIT,
) {
  const normalized = normalizeCnaeSearch(query);
  const numeric = /\d/.test(normalized) && /^[\d\s./-]+$/.test(normalized);
  const digits = normalized.replace(/\D/g, "");
  const terms = normalized.split(/\s+/).filter(Boolean);
  const options: CnaeOption[] = [];
  let total = 0;
  for (const entry of index) {
    if (numeric ? entry.digits.includes(digits) : terms.every((term) => entry.text.includes(term))) {
      total++;
      if (options.length < limit) options.push(entry.option);
    }
  }
  return { options, total };
}
