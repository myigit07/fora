"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createCompanyAction,
  createYoneticiAction,
  type AdminActionState,
} from "./actions";

type CompanyRow = {
  id: string;
  name: string;
  createdAt: string;
  userCount: number;
};

const initialState: AdminActionState = {};

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

export function AdminClient({
  secret,
  companies,
}: {
  secret: string;
  companies: CompanyRow[];
}) {
  const router = useRouter();
  const [companyState, companyAction] = useFormState(createCompanyAction, initialState);
  const [userState, userAction] = useFormState(createYoneticiAction, initialState);
  const [selectedCompanyId, setSelectedCompanyId] = useState(companies[0]?.id ?? "");

  useEffect(() => {
    if (companyState.success) {
      toast.success("Şirket oluşturuldu.");
      router.refresh();
    } else if (companyState.error) {
      toast.error(companyState.error);
    }
  }, [companyState, router]);

  useEffect(() => {
    if (userState.success) {
      toast.success("Kullanıcı oluşturuldu.");
      router.refresh();
    } else if (userState.error) {
      toast.error(userState.error);
    }
  }, [userState, router]);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto max-w-3xl space-y-8">
        <h1 className="text-xl font-bold">FORA Admin</h1>

        <section>
          <h2 className="mb-2 text-base font-semibold">Şirketler ({companies.length})</h2>
          <div className="overflow-x-auto rounded border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="p-2 font-medium">Ad</th>
                  <th className="p-2 font-medium">Kullanıcı Sayısı</th>
                  <th className="p-2 font-medium">Oluşturulma Tarihi</th>
                </tr>
              </thead>
              <tbody>
                {companies.length === 0 && (
                  <tr>
                    <td colSpan={3} className="p-3 text-center text-muted-foreground">
                      Henüz şirket yok.
                    </td>
                  </tr>
                )}
                {companies.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="p-2">{c.name}</td>
                    <td className="p-2">{c.userCount}</td>
                    <td className="p-2">
                      {new Date(c.createdAt).toLocaleDateString("tr-TR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="max-w-sm">
          <h2 className="mb-2 text-base font-semibold">Yeni Şirket Oluştur</h2>
          <form action={companyAction} className="space-y-3">
            <input type="hidden" name="secret" value={secret} />
            <div className="space-y-1.5">
              <Label htmlFor="name">Şirket Adı</Label>
              <Input id="name" name="name" required />
            </div>
            <SubmitButton label="Oluştur" pendingLabel="Oluşturuluyor..." />
          </form>
        </section>

        <section className="max-w-sm">
          <h2 className="mb-2 text-base font-semibold">İlk Yönetici Kullanıcı Oluştur</h2>
          <form action={userAction} className="space-y-3">
            <input type="hidden" name="secret" value={secret} />
            <div className="space-y-1.5">
              <Label htmlFor="companyId">Şirket</Label>
              <select
                id="companyId"
                name="companyId"
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
                required
                className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs"
              >
                <option value="" disabled>
                  Şirket seçin
                </option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adminName">Ad Soyad</Label>
              <Input id="adminName" name="name" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adminEmail">E-posta</Label>
              <Input id="adminEmail" name="email" type="email" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adminPassword">Şifre</Label>
              <Input id="adminPassword" name="password" type="password" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adminPasswordConfirm">Şifre (Tekrar)</Label>
              <Input
                id="adminPasswordConfirm"
                name="passwordConfirm"
                type="password"
                required
              />
            </div>
            <SubmitButton label="Kullanıcı Oluştur" pendingLabel="Oluşturuluyor..." />
          </form>
        </section>
      </div>
    </div>
  );
}
