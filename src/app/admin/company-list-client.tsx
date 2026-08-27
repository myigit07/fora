"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { logoutAdminAction } from "./actions";

type CompanyCard = {
  id: string;
  name: string;
  createdAt: string;
  userCount: number;
};

export function CompanyListClient({ companies }: { companies: CompanyCard[] }) {
  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-[-0.017em]">FORA Admin</h1>
          <div className="flex items-center gap-2">
            <Link href="/admin/logs">
              <Button type="button" variant="outline" size="sm">
                Denetim Kayıtları
              </Button>
            </Link>
            <form action={logoutAdminAction}>
              <Button type="submit" variant="ghost" size="sm">
                Çıkış
              </Button>
            </form>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/admin/companies/new">
            <Button type="button" size="sm">
              Firma Oluştur
            </Button>
          </Link>
        </div>

        <section className="space-y-3">
          <h2 className="text-base font-semibold">Şirketler ({companies.length})</h2>
          {companies.length === 0 && (
            <p className="text-sm text-muted-foreground">Henüz şirket yok.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {companies.map((c) => (
              <Link
                key={c.id}
                href={`/admin/companies/${c.id}`}
                className="block rounded-lg border p-4 transition-colors hover:bg-muted/40"
              >
                <h3 className="font-semibold">{c.name}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {c.userCount} kullanıcı · Oluşturulma:{" "}
                  {new Date(c.createdAt).toLocaleDateString("tr-TR")}
                </p>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">{c.id}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
