"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { clearAllListFilters } from "@/lib/list-filter-storage";
import { ChevronsLeft, ChevronsRight, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ROLE_LABELS } from "@/lib/labels";
import { SidebarNav } from "./sidebar-nav";

const STORAGE_KEY = "mfp-sidebar-collapsed";

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function AppSidebar({
  userName,
  userRole,
  companyLogoUrl,
}: {
  userName: string;
  userRole: string;
  companyLogoUrl?: string | null;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Standard SSR-hydration-safe "client has mounted" flag, plus reading
    // the collapsed preference from localStorage (a browser-only API).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "1") setCollapsed(true);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      return next;
    });
  }

  return (
    <aside
      className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-300 ease-in-out md:flex ${
        collapsed ? "w-[4.5rem]" : "w-64"
      }`}
      style={mounted ? undefined : { transitionDuration: "0ms" }}
    >
      <div className="flex h-14 items-center gap-2.5 border-b border-sidebar-border px-4">
        <div className="icon-chip-accent shrink-0 p-1.5">
          <Image
            src={companyLogoUrl || "/fora-logo.png"}
            alt="FORA"
            width={28}
            height={28}
            className="h-full w-full object-contain"
            priority
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable]">
        <SidebarNav
          collapsed={collapsed}
          userRole={userRole}
          onRequestExpand={() => {
            if (collapsed) toggleCollapsed();
          }}
        />
      </div>

      <div className="border-t border-sidebar-border p-2">
        <Button
          variant="ghost"
          onClick={toggleCollapsed}
          className="w-full justify-center text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          size="sm"
        >
          {collapsed ? (
            <ChevronsRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronsLeft className="h-4 w-4" />
              <span className="text-xs">Daralt</span>
            </>
          )}
        </Button>
      </div>

      <div className="border-t border-sidebar-border p-3">
        <div
          className={`flex items-center gap-2 rounded-lg px-1 py-1 ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback className="bg-muted text-xs font-semibold text-foreground">
              {initials(userName)}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="animate-page-in flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium text-sidebar-foreground">
                {userName}
              </span>
              <span className="truncate text-xs text-sidebar-foreground/60">
                {ROLE_LABELS[userRole] ?? userRole}
              </span>
            </div>
          )}
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="shrink-0 text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground"
              onClick={() => {
                clearAllListFilters();
                void signOut({ callbackUrl: "/login" });
              }}
              title="Çıkış Yap"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="border-t border-sidebar-border py-2 text-center">
          <Link
            href="/hakkinda"
            className="text-xs text-sidebar-foreground/40 transition-colors hover:text-sidebar-foreground/70"
          >
            Hakkında
          </Link>
        </div>
      )}
    </aside>
  );
}
