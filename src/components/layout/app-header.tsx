"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./user-menu";
import { HeaderSearch } from "./header-search";
import { ThemeToggle } from "./theme-toggle";

export function AppHeader({
  userName,
  userRole,
  companyLogoUrl,
}: {
  userName: string;
  userRole: string;
  companyLogoUrl?: string | null;
}) {
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  if (mobileSearchOpen) {
    return (
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background px-4">
        <HeaderSearch className="flex flex-1" userRole={userRole} />
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setMobileSearchOpen(false)}
        >
          <X className="h-5 w-5" />
          <span className="sr-only">Aramayı kapat</span>
        </Button>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-background px-4">
      <div className="flex items-center gap-2">
        <MobileNav userRole={userRole} companyLogoUrl={companyLogoUrl} />
      </div>
      <HeaderSearch className="hidden max-w-sm flex-1 md:flex" userRole={userRole} />
      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => setMobileSearchOpen(true)}
        >
          <Search className="h-5 w-5" />
          <span className="sr-only">Ara</span>
        </Button>
        <ThemeToggle />
        <UserMenu name={userName} role={userRole} />
      </div>
    </header>
  );
}
