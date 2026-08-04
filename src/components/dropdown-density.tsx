"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Açılır menü (Combobox / Select) içeriği bir portala render edilir; bu yüzden
 * DOM'da onu tetikleyen kompakt dialog'un (`.compact-forms`) ALTINDA yer almaz
 * ve o dialog'un font küçültmesini miras alamaz. React context ise portalı
 * geçtiği için, kompakt bir bağlamda olup olmadığını bu context ile taşıyoruz.
 * Combobox/Select bunu okuyup portallanan içeriğe doğrudan `compact-forms`
 * sınıfını ekler; böylece menü öğeleri de popup ile aynı (küçük) fontta olur.
 */
type Density = "default" | "compact";

const DropdownDensityContext = createContext<Density>("default");

export function DropdownDensityProvider({
  value,
  children,
}: {
  value: Density;
  children: ReactNode;
}) {
  return (
    <DropdownDensityContext.Provider value={value}>
      {children}
    </DropdownDensityContext.Provider>
  );
}

export function useDropdownDensity(): Density {
  return useContext(DropdownDensityContext);
}
