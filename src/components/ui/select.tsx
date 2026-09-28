"use client"

import * as React from "react"
import { Select as SelectPrimitive } from "@base-ui/react/select"

import { cn } from "@/lib/utils"
import { ChevronDownIcon, CheckIcon, XIcon } from "lucide-react"
import { useDropdownDensity } from "@/components/dropdown-density"

// Base UI Select defaults to `modal={true}`, which mounts a fullscreen
// InternalBackdrop + locks body scroll (scrollbar-gutter/overflow toggling)
// on EVERY open — inappropriate for in-page filter/form dropdowns (it made
// the whole page briefly un-scrollable/un-clickable + shifted layout). Force
// non-modal here; real modals use the separate Dialog/Sheet primitives.
// `modal` stays overridable via props. Cast back to the primitive's type so the
// generic Value/Multiple inference (typed onValueChange, SelectValue children)
// is preserved for consumers — a plain wrapper would erase it.
const Select = ((props: React.ComponentProps<typeof SelectPrimitive.Root>) => (
  <SelectPrimitive.Root data-slot="select" modal={false} {...props} />
)) as typeof SelectPrimitive.Root

function SelectGroup({ className, ...props }: SelectPrimitive.Group.Props) {
  return (
    <SelectPrimitive.Group
      data-slot="select-group"
      className={cn("scroll-my-1 p-1", className)}
      {...props}
    />
  )
}

function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn("flex flex-1 text-left", className)}
      {...props}
    />
  )
}

const SelectTrigger = React.forwardRef<
  React.ComponentRef<typeof SelectPrimitive.Trigger>,
  SelectPrimitive.Trigger.Props & {
    size?: "sm" | "default"
    // Opt-in clear (×) affordance. Pass a handler ONLY when a value is selected
    // (e.g. `onClear={value ? () => onChange("") : undefined}`) — the × then
    // shows before the chevron and resets the field without opening the popup.
    onClear?: () => void
  }
>(({ className, size = "default", children, onClear, ...props }, ref) => {
  return (
    <SelectPrimitive.Trigger
      ref={ref}
      data-slot="select-trigger"
      data-size={size}
      className={cn(
        "flex w-fit items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 data-[size=sm]:h-[max(28px,1.75rem)] data-[size=sm]:rounded-[min(var(--radius-md),10px)] *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {children}
      {onClear && (
        // role="button" span (not <button>) — the Trigger itself is a <button>,
        // so a nested button would be invalid DOM. stopPropagation keeps the
        // click from opening the select.
        <span
          role="button"
          tabIndex={-1}
          aria-label="Seçimi temizle"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            e.preventDefault()
            onClear()
          }}
          className="ml-auto text-muted-foreground opacity-70 transition-opacity hover:opacity-100"
        >
          <XIcon className="size-4" />
        </span>
      )}
      <SelectPrimitive.Icon
        render={
          <ChevronDownIcon className="pointer-events-none size-4 text-muted-foreground" />
        }
      />
    </SelectPrimitive.Trigger>
  )
})
SelectTrigger.displayName = "SelectTrigger"

function SelectContent({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  // Overlaps the popup over the trigger by default, which also disables the
  // open/close animation (see the `data-[align-trigger=true]:animate-none`
  // rule below) — keep it off so the popup always animates in cleanly below
  // the trigger instead of covering it.
  alignItemWithTrigger = false,
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<
    SelectPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset" | "alignItemWithTrigger"
  >) {
  const density = useDropdownDensity()
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        alignItemWithTrigger={alignItemWithTrigger}
        // side:"none" → menü her zaman aşağı açılır (yer yoksa bile yukarı
        // çevrilmez); align:"shift" ile yatayda ekran içinde tutulur.
        collisionAvoidance={{ side: "none", align: "shift", fallbackAxisSide: "none" }}
        className="isolate z-50"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          data-align-trigger={alignItemWithTrigger}
          className={cn("relative isolate z-50 max-h-[min(18rem,var(--available-height))] w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-150 data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=bottom]:data-closed:slide-out-to-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-[side=top]:data-closed:slide-out-to-bottom-2 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0", density === "compact" && "compact-forms", className )}
          {...props}
        >
          {/* Base UI scroll okları (ScrollUp/DownArrow) kaldırıldı: son öğenin
              üstünde gereksiz bir aşağı-ok gösteriyor ve üstüne gelince oto-
              kaydırıp listeyi yeniden boyutlandırıyordu. Sabit max-height +
              overflow-y-auto ile uzun listeler normal şekilde kaydırılır. */}
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

function SelectLabel({
  className,
  ...props
}: SelectPrimitive.GroupLabel.Props) {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-label"
      className={cn("px-1.5 py-1 text-xs text-muted-foreground", className)}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  ...props
}: SelectPrimitive.Item.Props) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        // Vurgulanan (klavye/hover) öğe: yarı-şeffaf yeşil (accent/50), net yeşil
        // değil. Metin rengi değişmez — şeffaf zemin üstünde varsayılan metin
        // daha okunaklı.
        "dropdown-animated-item relative flex min-h-[28px] w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent/50 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2",
        className
      )}
      {...props}
    >
      <SelectPrimitive.ItemText className="flex flex-1 shrink-0 gap-2 whitespace-nowrap">
        {children}
      </SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator
        render={
          <span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />
        }
      >
        <CheckIcon className="pointer-events-none" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

function SelectSeparator({
  className,
  ...props
}: SelectPrimitive.Separator.Props) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  )
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
}
