"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  DEFAULT_COUNTRY_CODE,
  composePhone,
  formatNationalDigits,
  maxNationalDigits,
  sanitizeCountryCode,
  splitPhoneForInput,
} from "@/lib/phone";

type Props = {
  /** Saklanan tek değer ("+90 532 123 45 67"); boş = telefon yok. */
  value: string | null | undefined;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
} & Pick<ComponentProps<"input">, "id" | "aria-describedby" | "aria-invalid" | "aria-label">;

// Tüm telefon alanlarının TEK girişi (Müşteri Kartı, hızlı müşteri, acente
// formları, Firma İletişim No): ülke kodu kutusu (varsayılan +90) + numara kutusu
// (yalnız rakam, yazarken boşluklu; +90'da XXX XXX XX XX / 10 rakam, diğer
// kodlarda E.164'e göre en fazla 15 rakam). Değer yine tek metin olarak saklanır;
// sunucu libphonenumber ile doğrular (src/lib/phone-validation.ts).
// Ayrıştırılamayan eski bir değer olduğu gibi gösterilir; kullanıcı kutulara
// dokunmadıkça onChange çağrılmaz → değer aynen geri gider (sunucu yalnız
// değişen numarayı doğrular). WhatsApp yönetici numaraları bunu KULLANMAZ.
export function PhoneInput({
  value,
  onChange,
  disabled,
  className,
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  "aria-label": ariaLabel,
}: Props) {
  const initial = splitPhoneForInput(value);
  // Eski (ayrıştırılamayan) değer: kullanıcı yazana kadar ham metin gösterilir.
  const [legacyRaw, setLegacyRaw] = useState<string | null>(initial ? null : (value ?? "").trim());
  const [countryCode, setCountryCode] = useState(initial?.countryCode ?? DEFAULT_COUNTRY_CODE);
  const [national, setNational] = useState(
    initial ? formatNationalDigits(initial.countryCode, initial.national) : ""
  );

  // Dışarıdan gelen değer (form sıfırlama, kayıt sonrası yenileme) kutulara
  // yansıtılır; kendi gönderdiğimiz değer geri geldiğinde dokunulmaz.
  const lastEmitted = useRef<string | null>(null);
  useEffect(() => {
    const v = (value ?? "").trim();
    if (lastEmitted.current !== null && v === lastEmitted.current) return;
    lastEmitted.current = null;
    const parts = splitPhoneForInput(v);
    setLegacyRaw(parts ? null : v);
    setCountryCode(parts?.countryCode ?? DEFAULT_COUNTRY_CODE);
    setNational(parts ? formatNationalDigits(parts.countryCode, parts.national) : "");
  }, [value]);

  function emit(cc: string, nationalRaw: string) {
    const next = composePhone(cc || DEFAULT_COUNTRY_CODE, nationalRaw);
    lastEmitted.current = next;
    onChange(next);
  }

  function handleCountryCode(raw: string) {
    const cc = sanitizeCountryCode(raw);
    setCountryCode(cc);
    if (legacyRaw !== null) return; // eski değer: numara yazılana kadar gönderme
    // Kod değişince numara yeni sınıra göre yeniden biçimlenir.
    const formatted = formatNationalDigits(cc || DEFAULT_COUNTRY_CODE, national);
    setNational(formatted);
    emit(cc, formatted);
  }

  function handleNational(raw: string) {
    const cc = countryCode || DEFAULT_COUNTRY_CODE;
    // Eski değer gösterilirken ilk düzenleme: kutudaki metnin rakamları alınır ve
    // normal (biçimli) girişe geçilir.
    if (legacyRaw !== null) setLegacyRaw(null);
    const formatted = formatNationalDigits(cc, raw);
    setNational(formatted);
    emit(cc, formatted);
  }

  const cc = countryCode || DEFAULT_COUNTRY_CODE;
  const placeholder = cc === "90" ? "5XX XXX XX XX" : "Numara";

  return (
    <div className={cn("space-y-1", className)}>
      <div className="flex gap-2">
        <div className="relative w-20 shrink-0">
          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
            +
          </span>
          <Input
            inputMode="numeric"
            autoComplete="tel-country-code"
            aria-label="Ülke kodu"
            value={countryCode}
            onChange={(e) => handleCountryCode(e.target.value)}
            disabled={disabled}
            maxLength={3}
            placeholder={DEFAULT_COUNTRY_CODE}
            className="pl-5"
          />
        </div>
        <Input
          id={id}
          aria-describedby={describedBy}
          aria-invalid={invalid}
          aria-label={ariaLabel}
          inputMode="tel"
          autoComplete="tel-national"
          value={legacyRaw ?? national}
          onChange={(e) => handleNational(e.target.value)}
          disabled={disabled}
          // Eski değer gösterilirken sınır uygulanmaz (ham metin olduğu gibi).
          maxLength={legacyRaw !== null ? undefined : maxNationalDigits(cc) + Math.ceil(maxNationalDigits(cc) / 3)}
          placeholder={placeholder}
          className="min-w-0 flex-1"
        />
      </div>
      {legacyRaw !== null && legacyRaw !== "" && (
        <p className="text-xs text-muted-foreground">
          Eski biçimde kayıtlı; değiştirmek için numarayı yeniden yazın.
        </p>
      )}
    </div>
  );
}
