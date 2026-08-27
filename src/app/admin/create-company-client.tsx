"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createCompanyAction, type AdminActionState } from "./actions";

const initialState: AdminActionState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Oluşturuluyor..." : "Oluştur"}
    </Button>
  );
}

export function CreateCompanyClient() {
  const router = useRouter();
  const [state, action] = useActionState(createCompanyAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Şirket oluşturuldu. Varsayılan kataloglar hazırlandı.");
      router.push("/admin");
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, router]);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-semibold tracking-[-0.017em]">Firma Oluştur</h1>
          <Link href="/admin">
            <Button type="button" variant="ghost" size="sm">
              Geri
            </Button>
          </Link>
        </div>

        <form action={action} className="space-y-4 rounded-lg border p-6">
          <div className="space-y-1.5">
            <Label htmlFor="name">Şirket Adı</Label>
            <Input id="name" name="name" required />
          </div>
          <p className="text-xs text-muted-foreground">
            Firma oluşturulunca varsayılan masraf kalemi, daire tipi, cephe ve para
            birimi katalogları otomatik hazırlanır. Kullanıcıları daha sonra
            &quot;Kullanıcı Oluştur&quot; ekranından ekleyebilirsiniz.
          </p>
          <SubmitButton />
        </form>
      </div>
    </div>
  );
}
