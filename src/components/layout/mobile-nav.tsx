"use client";

import { useState } from "react";
import { Menu, Building } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { SidebarNav } from "./sidebar-nav";

export function MobileNav() {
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
          <div className="icon-chip-accent shadow-sm">
            <Building className="h-4 w-4 text-primary" />
          </div>
          <SheetTitle className="text-sm leading-tight tracking-tight text-sidebar-foreground">
            Müşteri Finans Portalı
          </SheetTitle>
        </div>
        <SidebarNav onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
