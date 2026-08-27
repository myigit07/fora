"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ROLE_LABELS } from "@/lib/labels";
import { createUserAction, type AdminActionState } from "./actions";

const ROLE_OPTIONS = ["YONETICI", "FINANS", "SATIS"] as const;
const initialState: AdminActionState = {};
const selectClassName =
  "border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Oluşturuluyor..." : "Kullanıcı Oluştur"}
    </Button>
  );
}

// The company is fixed by the route context (reached only from a company's
// detail page), so it's shown locked and submitted via a hidden field — no
// selector.
export function CreateUserClient({
  company,
}: {
  company: { id: string; name: string };
}) {
  const router = useRouter();
  const [state, action] = useActionState(createUserAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Kullanıcı oluşturuldu.");
      router.push(`/admin/companies/${company.id}`);
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, router, company.id]);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-[-0.017em]">Kullanıcı Oluştur</h1>
          <Link href={`/admin/companies/${company.id}`}>
            <Button type="button" variant="ghost" size="sm">
              Geri
            </Button>
          </Link>
        </div>

        <form action={action} className="space-y-4 rounded-lg border p-6">
          <input type="hidden" name="companyId" value={company.id} />
          <div className="space-y-1.5">
            <Label htmlFor="companyName">Şirket</Label>
            <Input id="companyName" value={company.name} disabled readOnly />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="role">Rol</Label>
            <select
              id="role"
              name="role"
              defaultValue="YONETICI"
              required
              className={selectClassName}
            >
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Ad Soyad</Label>
            <Input id="name" name="name" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">E-posta</Label>
            <Input id="email" name="email" type="email" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Şifre</Label>
            <Input id="password" name="password" type="password" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="passwordConfirm">Şifre (Tekrar)</Label>
            <Input id="passwordConfirm" name="passwordConfirm" type="password" required />
          </div>
          <SubmitButton />
        </form>
      </div>
    </div>
  );
}
