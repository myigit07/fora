"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/lib/labels";
import {
  createCompanyAction,
  updateCompanyAction,
  createUserAction,
  updateUserAction,
  addWhatsAppNumberAction,
  removeWhatsAppNumberAction,
  importWhatsAppCompanyMapAction,
  type AdminActionState,
} from "./actions";

const ROLE_OPTIONS = ["YONETICI", "FINANS", "SATIS"] as const;
type Role = (typeof ROLE_OPTIONS)[number];

type UserRowData = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
};

type WhatsAppNumberData = {
  id: string;
  phoneNumber: string;
  createdAt: string;
};

type CompanyRowData = {
  id: string;
  name: string;
  createdAt: string;
  users: UserRowData[];
  whatsAppNumbers: WhatsAppNumberData[];
};

type PendingImportEntry = {
  phone: string;
  companyId: string;
  companyName: string | null;
};

const initialState: AdminActionState = {};
const selectClassName =
  "border-input flex h-8 rounded-md border bg-transparent px-2 text-sm shadow-xs";

function SubmitButton({
  label,
  pendingLabel,
  size,
}: {
  label: string;
  pendingLabel: string;
  size?: "sm" | "default";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size={size} disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

function CompanyNameEditor({
  company,
  secret,
  onSaved,
  onCancel,
}: {
  company: CompanyRowData;
  secret: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [state, action] = useFormState(updateCompanyAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Şirket adı güncellendi.");
      onSaved();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="secret" value={secret} />
      <input type="hidden" name="companyId" value={company.id} />
      <Input name="name" defaultValue={company.name} className="h-8 max-w-xs" required />
      <SubmitButton label="Kaydet" pendingLabel="Kaydediliyor..." size="sm" />
      <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
        İptal
      </Button>
    </form>
  );
}

function UserRowItem({
  user,
  secret,
  onChanged,
}: {
  user: UserRowData;
  secret: string;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useFormState(updateUserAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Kullanıcı güncellendi.");
      setEditing(false);
      onChanged();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (editing) {
    return (
      <tr className="border-t">
        <td className="p-2" colSpan={5}>
          <form action={action} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="secret" value={secret} />
            <input type="hidden" name="userId" value={user.id} />
            <span className="text-sm font-medium">{user.name}</span>
            <select name="role" defaultValue={user.role} className={selectClassName}>
              {ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" name="isActive" defaultChecked={user.isActive} />
              Aktif
            </label>
            <SubmitButton label="Kaydet" pendingLabel="Kaydediliyor..." size="sm" />
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              İptal
            </Button>
          </form>
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-t">
      <td className="p-2">{user.name}</td>
      <td className="p-2">{user.email}</td>
      <td className="p-2">{ROLE_LABELS[user.role]}</td>
      <td className="p-2">
        <Badge variant={user.isActive ? "default" : "outline"}>
          {user.isActive ? "Aktif" : "Pasif"}
        </Badge>
      </td>
      <td className="p-2 text-right">
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Düzenle
        </Button>
      </td>
    </tr>
  );
}

function UsersTable({
  users,
  secret,
  onChanged,
}: {
  users: UserRowData[];
  secret: string;
  onChanged: () => void;
}) {
  return (
    <div className="overflow-x-auto rounded border">
      <table className="w-full text-left text-sm">
        <thead className="bg-muted/50">
          <tr>
            <th className="p-2 font-medium">Ad</th>
            <th className="p-2 font-medium">E-posta</th>
            <th className="p-2 font-medium">Rol</th>
            <th className="p-2 font-medium">Durum</th>
            <th className="p-2 font-medium" />
          </tr>
        </thead>
        <tbody>
          {users.length === 0 && (
            <tr>
              <td colSpan={5} className="p-3 text-center text-muted-foreground">
                Henüz kullanıcı yok.
              </td>
            </tr>
          )}
          {users.map((u) => (
            <UserRowItem key={u.id} user={u} secret={secret} onChanged={onChanged} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WhatsAppNumberRow({
  companyId,
  entry,
  secret,
  onChanged,
}: {
  companyId: string;
  entry: WhatsAppNumberData;
  secret: string;
  onChanged: () => void;
}) {
  const [state, action] = useFormState(removeWhatsAppNumberAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Numara kaldırıldı.");
      onChanged();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <tr className="border-t" data-company-id={companyId}>
      <td className="p-2 font-mono">{entry.phoneNumber}</td>
      <td className="p-2 text-muted-foreground">
        {new Date(entry.createdAt).toLocaleDateString("tr-TR")}
      </td>
      <td className="p-2 text-right">
        <form action={action}>
          <input type="hidden" name="secret" value={secret} />
          <input type="hidden" name="id" value={entry.id} />
          <SubmitButton label="Sil" pendingLabel="Siliniyor..." size="sm" />
        </form>
      </td>
    </tr>
  );
}

function AddWhatsAppNumberForm({
  companyId,
  secret,
  onAdded,
}: {
  companyId: string;
  secret: string;
  onAdded: () => void;
}) {
  const [state, action] = useFormState(addWhatsAppNumberAction, initialState);
  const [phoneNumber, setPhoneNumber] = useState("");

  useEffect(() => {
    if (state.success) {
      toast.success("Numara eklendi.");
      setPhoneNumber("");
      onAdded();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="secret" value={secret} />
      <input type="hidden" name="companyId" value={companyId} />
      <Input
        name="phoneNumber"
        placeholder="+905551112233"
        value={phoneNumber}
        onChange={(e) => setPhoneNumber(e.target.value)}
        className="h-8 max-w-[180px]"
        required
      />
      <SubmitButton label="Ekle" pendingLabel="Ekleniyor..." size="sm" />
    </form>
  );
}

function WhatsAppSection({
  companyId,
  numbers,
  secret,
}: {
  companyId: string;
  numbers: WhatsAppNumberData[];
  secret: string;
}) {
  const router = useRouter();

  return (
    <div className="mt-4">
      <h4 className="mb-2 text-sm font-medium">WhatsApp Numaraları</h4>
      <div className="overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2 font-medium">Numara</th>
              <th className="p-2 font-medium">Eklenme</th>
              <th className="p-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {numbers.length === 0 && (
              <tr>
                <td colSpan={3} className="p-3 text-center text-muted-foreground">
                  Henüz numara yok.
                </td>
              </tr>
            )}
            {numbers.map((n) => (
              <WhatsAppNumberRow
                key={n.id}
                companyId={companyId}
                entry={n}
                secret={secret}
                onChanged={() => router.refresh()}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2">
        <AddWhatsAppNumberForm
          companyId={companyId}
          secret={secret}
          onAdded={() => router.refresh()}
        />
      </div>
    </div>
  );
}

function ImportCompanyMapBanner({
  entries,
  secret,
}: {
  entries: PendingImportEntry[];
  secret: string;
}) {
  const router = useRouter();
  const [state, action] = useFormState(importWhatsAppCompanyMapAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Numaralar veritabanına aktarıldı.");
      router.refresh();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <div className="rounded border border-amber-500/50 bg-amber-500/10 p-4">
      <p className="text-sm">
        <strong>WHATSAPP_COMPANY_MAP</strong> ortam değişkeninde veritabanına henüz
        aktarılmamış {entries.length} numara bulundu:
      </p>
      <ul className="my-2 space-y-0.5 text-xs text-muted-foreground">
        {entries.map((e) => (
          <li key={e.phone} className="font-mono">
            {e.phone} → {e.companyName ?? `bilinmeyen şirket (${e.companyId})`}
          </li>
        ))}
      </ul>
      <form action={action}>
        <input type="hidden" name="secret" value={secret} />
        <SubmitButton label="Veritabanına Aktar" pendingLabel="Aktarılıyor..." size="sm" />
      </form>
    </div>
  );
}

function CompanySection({ company, secret }: { company: CompanyRowData; secret: string }) {
  const router = useRouter();
  const [editingName, setEditingName] = useState(false);

  return (
    <div className="rounded border p-4">
      <div className="mb-3">
        {editingName ? (
          <CompanyNameEditor
            company={company}
            secret={secret}
            onSaved={() => {
              setEditingName(false);
              router.refresh();
            }}
            onCancel={() => setEditingName(false)}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{company.name}</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditingName(true)}
            >
              Düzenle
            </Button>
          </div>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">
          ID: <span className="font-mono">{company.id}</span> ·{" "}
          Oluşturulma: {new Date(company.createdAt).toLocaleDateString("tr-TR")} ·{" "}
          {company.users.length} kullanıcı
        </p>
      </div>
      <UsersTable
        users={company.users}
        secret={secret}
        onChanged={() => router.refresh()}
      />
      <WhatsAppSection
        companyId={company.id}
        numbers={company.whatsAppNumbers}
        secret={secret}
      />
    </div>
  );
}

export function AdminClient({
  secret,
  companies,
  pendingImport,
}: {
  secret: string;
  companies: CompanyRowData[];
  pendingImport: PendingImportEntry[];
}) {
  const router = useRouter();
  const [companyState, companyAction] = useFormState(createCompanyAction, initialState);
  const [userState, userAction] = useFormState(createUserAction, initialState);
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
      <div className="mx-auto max-w-4xl space-y-8">
        <h1 className="text-xl font-bold">FORA Admin</h1>

        {pendingImport.length > 0 && (
          <ImportCompanyMapBanner entries={pendingImport} secret={secret} />
        )}

        <section className="space-y-4">
          <h2 className="text-base font-semibold">Şirketler ({companies.length})</h2>
          {companies.length === 0 && (
            <p className="text-sm text-muted-foreground">Henüz şirket yok.</p>
          )}
          {companies.map((c) => (
            <CompanySection key={c.id} company={c} secret={secret} />
          ))}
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
          <h2 className="mb-2 text-base font-semibold">Yeni Kullanıcı Oluştur</h2>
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
              <Label htmlFor="newUserRole">Rol</Label>
              <select
                id="newUserRole"
                name="role"
                defaultValue="YONETICI"
                required
                className="border-input flex h-9 w-full rounded-md border bg-transparent px-3 py-1 text-sm shadow-xs"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newUserName">Ad Soyad</Label>
              <Input id="newUserName" name="name" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newUserEmail">E-posta</Label>
              <Input id="newUserEmail" name="email" type="email" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newUserPassword">Şifre</Label>
              <Input id="newUserPassword" name="password" type="password" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="newUserPasswordConfirm">Şifre (Tekrar)</Label>
              <Input
                id="newUserPasswordConfirm"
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
