"use client";

import { cn } from "@/lib/utils";
import {
  CONTRACT_LANGUAGES,
  CONTRACT_LANGUAGE_LABELS,
  type ContractLanguageAvailability,
} from "@/lib/contract/language";
import type { ContractLanguage } from "@/generated/prisma/client";

// "Hangi dilde sözleşme oluşturmak istiyorsunuz?" — the required language step at
// the top of both "Sözleşme Oluştur" dialogs (tekli + toplu). Deliberately has NO
// default: the dialogs reset it to null on every open so the user picks each
// time. A language whose (type-specific) template isn't uploaded is disabled with
// a "şablon yüklenmemiş" note; the server re-checks both (see the generate actions).
export function ContractLanguagePicker({
  availability,
  value,
  onChange,
  name,
}: {
  availability: ContractLanguageAvailability;
  value: ContractLanguage | null;
  onChange: (value: ContractLanguage) => void;
  // Unique radio-group name per dialog instance.
  name: string;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">
        Hangi dilde sözleşme oluşturmak istiyorsunuz?
      </legend>
      {CONTRACT_LANGUAGES.map((language) => {
        const enabled = availability[language];
        const checked = value === language;
        return (
          <label
            key={language}
            className={cn(
              "flex items-center gap-2.5 rounded-lg border p-2.5 text-sm transition-colors",
              enabled ? "cursor-pointer hover:bg-muted/40" : "cursor-not-allowed opacity-60",
              checked && "border-primary bg-primary/5"
            )}
          >
            <input
              type="radio"
              name={name}
              value={language}
              className="accent-primary"
              checked={checked}
              disabled={!enabled}
              onChange={() => onChange(language)}
            />
            <span className="min-w-0 flex-1 font-medium">
              {CONTRACT_LANGUAGE_LABELS[language]}
            </span>
            {!enabled && (
              <span className="shrink-0 text-xs text-muted-foreground">şablon yüklenmemiş</span>
            )}
          </label>
        );
      })}
    </fieldset>
  );
}
