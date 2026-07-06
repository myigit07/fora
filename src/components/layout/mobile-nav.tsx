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
        <div className="flex items-center gap-2 border-b border-sidebar-border px-4 py-4">
          <Building className="h-5 w-5 text-sidebar-primary" />
          <SheetTitle className="text-sm font-semibold leading-tight text-sidebar-foreground">
            Müşteri Finans Portalı
          </SheetTitle>
        </div>
        <SidebarNav onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
