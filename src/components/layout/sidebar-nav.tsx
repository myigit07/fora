"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { QuickCollectionDialog } from "@/components/quick-collection-dialog";
import { QuickSaleDialog } from "@/components/quick-sale-dialog";
import { NAV_ITEMS } from "./nav-items";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function ActiveIndicator({ active, pathname }: { active: boolean; pathname: string }) {
  if (!active) return null;
  return (
    <span
      key={pathname}
      className="absolute inset-y-1 left-0 w-0.5 animate-in slide-in-from-left-1 rounded-full bg-sidebar-primary fade-in duration-200"
    />
  );
}

export function SidebarNav({
  onNavigate,
  collapsed = false,
  onRequestExpand,
  userRole,
}: {
  onNavigate?: () => void;
  collapsed?: boolean;
  onRequestExpand?: () => void;
  userRole?: string;
}) {
  const pathname = usePathname();
  const [openLabel, setOpenLabel] = useState<string | null>(() => {
    const match = NAV_ITEMS.find((item) =>
      item.children?.some((child) => isActive(pathname, child.href))
    );
    return match?.label ?? null;
  });

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.roles || (!!userRole && item.roles.includes(userRole))
  );

  function renderItem(item: (typeof visibleItems)[number]) {
        const Icon = item.icon;

        if (item.action) {
          const actionTrigger = (
            <button
              type="button"
              title={collapsed ? item.label : undefined}
              className={cn(
                "relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/90 transition-all duration-150 hover:bg-muted hover:text-foreground",
                collapsed && "justify-center"
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && item.label}
            </button>
          );

          return item.action === "quick-collection" ? (
            <QuickCollectionDialog key={item.label} trigger={actionTrigger} />
          ) : (
            <QuickSaleDialog key={item.label} trigger={actionTrigger} />
          );
        }

        if (item.children) {
          const isOpen = openLabel === item.label && !collapsed;
          const hasActiveChild = item.children.some((child) =>
            isActive(pathname, child.href)
          );

          return (
            <div key={item.label}>
              <button
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => {
                  if (collapsed) {
                    onRequestExpand?.();
                    setOpenLabel(item.label);
                    return;
                  }
                  setOpenLabel(isOpen ? null : item.label);
                }}
                className={cn(
                  "relative flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/90 transition-all duration-150 hover:bg-muted hover:text-foreground",
                  collapsed && "justify-center",
                  hasActiveChild && "bg-sidebar-accent/60 text-sidebar-primary"
                )}
              >
                <ActiveIndicator active={hasActiveChild} pathname={pathname} />
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && (
                  <>
                    <span className="flex-1 text-left">{item.label}</span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 transition-transform duration-200",
                        isOpen && "rotate-180"
                      )}
                    />
                  </>
                )}
              </button>
              {isOpen && (
                <div className="mt-1 flex animate-page-in flex-col gap-1 border-l border-sidebar-border pl-8">
                  {item.children.map((child) => (
                    <Link
                      key={child.href}
                      href={child.href}
                      onClick={onNavigate}
                      className={cn(
                        "relative rounded-md px-3 py-1.5 text-sm text-sidebar-foreground/80 transition-colors duration-150 hover:bg-muted hover:text-foreground",
                        isActive(pathname, child.href) &&
                          "bg-sidebar-accent font-medium text-sidebar-primary"
                      )}
                    >
                      {child.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        }

        const active = isActive(pathname, item.href!);

        return (
          <Link
            key={item.href}
            href={item.href!}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={cn(
              "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground/90 transition-all duration-150 hover:bg-muted hover:text-foreground",
              collapsed && "justify-center",
              active && "bg-sidebar-accent text-sidebar-primary"
            )}
          >
            <ActiveIndicator active={active} pathname={pathname} />
            <Icon className="h-4 w-4 shrink-0" />
            {!collapsed && item.label}
          </Link>
        );
  }

  return (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
      {visibleItems.map((item, idx) => {
        const isLastVisible = idx === visibleItems.length - 1;
        return (
          <div key={item.label} className="contents">
            {renderItem(item)}
            {item.separatorAfter && !isLastVisible && (
              <div
                role="separator"
                className="my-2 h-px bg-sidebar-border"
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}
