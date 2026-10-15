import type { ContractLanguage } from "@/generated/prisma/client";

// Sözleşme dili — the language combination a contract .docx is generated in.
// Chosen on EVERY "Sözleşme Oluştur" (never stored on the Contract); each
// (TEKLI/TOPLU × language) pair has its own uploaded template file (see
// ContractTemplate.language). The generated data is language-agnostic (fill.ts
// always fills both *_ru and *_en tags) — the language only picks the file.
// Pure constants/helpers: safe to import from client components.

export const CONTRACT_LANGUAGES = ["TR", "TR_RU", "TR_EN"] as const satisfies readonly ContractLanguage[];

export const CONTRACT_LANGUAGE_LABELS: Record<ContractLanguage, string> = {
  TR: "Türkçe",
  TR_RU: "Türkçe-Rusça",
  TR_EN: "Türkçe-İngilizce",
};

// Suffix appended to the generated file name (sozlesme-A-12-…-tr-en.docx).
export const CONTRACT_LANGUAGE_FILE_SUFFIX: Record<ContractLanguage, string> = {
  TR: "tr",
  TR_RU: "tr-ru",
  TR_EN: "tr-en",
};

/** Validates an untrusted value (server-action input); null when not a language. */
export function parseContractLanguage(value: unknown): ContractLanguage | null {
  return typeof value === "string" && (CONTRACT_LANGUAGES as readonly string[]).includes(value)
    ? (value as ContractLanguage)
    : null;
}

/** Per-language availability of an ACTIVE template (drives the picker). */
export type ContractLanguageAvailability = Record<ContractLanguage, boolean>;

export function languageAvailability(
  activeLanguages: Iterable<ContractLanguage>
): ContractLanguageAvailability {
  const set = new Set(activeLanguages);
  return { TR: set.has("TR"), TR_RU: set.has("TR_RU"), TR_EN: set.has("TR_EN") };
}
