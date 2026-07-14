"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { createCompanyAndAdmin, type SetupState } from "./actions";

const initialState: SetupState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "Oluşturuluyor..." : "Kurulumu Tamamla"}
    </Button>
  );
}

export function SetupForm() {
  const router = useRouter();
  const [state, formAction] = useActionState(createCompanyAndAdmin, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Kurulum tamamlandı. Şimdi giriş yapabilirsiniz.");
      router.push("/login");
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, router]);

  return (
    <Card className="shadow-xl">
      <CardContent className="p-6">
        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="companyName">Şirket Adı</Label>
            <Input
              id="companyName"
              name="companyName"
              placeholder="Örnek İnşaat A.Ş."
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adminName">Yönetici Ad Soyad</Label>
            <Input id="adminName" name="adminName" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="adminEmail">E-posta</Label>
            <Input id="adminEmail" name="adminEmail" type="email" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Şifre</Label>
            <Input id="password" name="password" type="password" required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="passwordConfirm">Şifre (Tekrar)</Label>
            <Input
              id="passwordConfirm"
              name="passwordConfirm"
              type="password"
              required
            />
          </div>
          <SubmitButton />
        </form>
      </CardContent>
    </Card>
  );
}
