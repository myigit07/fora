"use client"

import * as React from "react"
import { Input } from "@/components/ui/input"

function formatForDisplay(value: number | undefined | null, decimals: number): string {
  if (value === undefined || value === null || Number.isNaN(value)) return ""
  return value.toLocaleString("tr-TR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  })
}

function sanitizeAndFormat(raw: string, decimals: number) {
  const negative = raw.trim().startsWith("-")
  const digitsAndComma = raw.replace(/[^0-9,]/g, "")

  const firstComma = digitsAndComma.indexOf(",")
  let intPart = firstComma === -1 ? digitsAndComma : digitsAndComma.slice(0, firstComma)
  let decPart: string | undefined =
    firstComma === -1 ? undefined : digitsAndComma.slice(firstComma + 1).replace(/,/g, "")

  intPart = intPart.replace(/^0+(?=\d)/, "")
  if (decPart !== undefined && decimals > 0) {
    decPart = decPart.slice(0, decimals)
  } else {
    decPart = undefined
  }

  const groupedInt = intPart ? Number(intPart).toLocaleString("tr-TR") : ""
  let display = groupedInt
  if (decPart !== undefined) {
    display = `${groupedInt || "0"},${decPart}`
  }
  const hasValue = Boolean(groupedInt || decPart)
  if (negative && hasValue) {
    display = `-${display}`
  }

  const numeric = hasValue
    ? (negative ? -1 : 1) * Number(`${intPart || "0"}.${decPart || "0"}`)
    : 0

  return { display, numeric }
}

export type NumberInputProps = Omit<
  React.ComponentProps<typeof Input>,
  "value" | "onChange" | "type"
> & {
  value: number | undefined | null
  onChange: (value: number) => void
  decimals?: number
  /**
   * Boşaltılan kutu 0 yerine NaN bildirir (çağıran "boş" olarak ele alır).
   * Varsayılan false: mevcut alanlar boşu 0 olarak almaya devam eder.
   */
  emptyAsNaN?: boolean
}

const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  ({ value, onChange, decimals = 2, emptyAsNaN = false, onFocus, onBlur, ...props }, ref) => {
    const [display, setDisplay] = React.useState(() => formatForDisplay(value, decimals))
    const [focused, setFocused] = React.useState(false)

    React.useEffect(() => {
      if (!focused) {
        setDisplay(formatForDisplay(value, decimals))
      }
    }, [value, decimals, focused])

    return (
      <Input
        ref={ref}
        type="text"
        inputMode="decimal"
        value={display}
        onFocus={(e) => {
          setFocused(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setFocused(false)
          setDisplay(formatForDisplay(value, decimals))
          onBlur?.(e)
        }}
        onChange={(e) => {
          const input = e.target
          const cursorPos = input.selectionStart ?? input.value.length
          const charsAfterCursor = input.value.length - cursorPos

          const { display: newDisplay, numeric } = sanitizeAndFormat(input.value, decimals)
          setDisplay(newDisplay)
          onChange(emptyAsNaN && newDisplay === "" ? Number.NaN : numeric)

          requestAnimationFrame(() => {
            const pos = Math.max(0, newDisplay.length - charsAfterCursor)
            input.setSelectionRange(pos, pos)
          })
        }}
        {...props}
      />
    )
  }
)
NumberInput.displayName = "NumberInput"

export { NumberInput }
