"use client";

import { useActionState, useEffect } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAdminAction, type AdminActionState } from "./actions";

const initialState: AdminActionState = {};

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? "Giriş yapılıyor..." : "Giriş"}
    </Button>
  );
}

export function AdminLoginClient() {
  const [state, action] = useActionState(loginAdminAction, initialState);

  useEffect(() => {
    if (state.error) toast.error(state.error);
  }, [state]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <form action={action} className="w-full max-w-xs space-y-4 rounded-lg border p-6">
        <div>
          <h1 className="text-lg font-semibold tracking-[-0.014em]">FORA Admin</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Devam etmek için yönetici anahtarını girin.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="secret">Yönetici Anahtarı</Label>
          <Input id="secret" name="secret" type="password" autoComplete="off" required />
        </div>
        <SubmitButton />
      </form>
    </div>
  );
}
