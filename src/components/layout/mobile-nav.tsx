"use client";

import { useState } from "react";
import Image from "next/image";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarNav } from "./sidebar-nav";

export function MobileNav({
  userRole,
  companyLogoUrl,
}: {
  userRole?: string;
  companyLogoUrl?: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button variant="ghost" size="icon" className="md:hidden" />
        }
      >
        <Menu className="h-5 w-5" />
        <span className="sr-only">Menüyü aç</span>
      </SheetTrigger>
      <SheetContent side="left" className="flex flex-col bg-sidebar p-0">
        <div className="flex items-center gap-2.5 border-b border-sidebar-border px-4 py-4">
          <div className="icon-chip-accent shrink-0 p-1.5 shadow-sm">
            <Image
              src={companyLogoUrl || "/fora-logo.png"}
              alt="FORA"
              width={28}
              height={28}
              className="h-full w-full object-contain"
            />
          </div>
          <SheetTitle className="text-sm leading-tight tracking-tight text-sidebar-foreground">
            FORA
          </SheetTitle>
        </div>
        <SidebarNav onNavigate={() => setOpen(false)} userRole={userRole} />
      </SheetContent>
    </Sheet>
  );
}
