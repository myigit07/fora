"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS, NOTIFICATION_EVENT_LABELS } from "@/lib/labels";
import {
  createCompanyAction,
  updateCompanyAction,
  createUserAction,
  updateUserAction,
  addWhatsAppNumberAction,
  removeWhatsAppNumberAction,
  toggleNotificationSettingAction,
  type AdminActionState,
} from "./actions";
import { ExpenseItemsSection, type ExpenseItemData } from "./expense-items-section";
import {
  ApartmentTypeOptionsSection,
  type ApartmentTypeOptionData,
} from "./apartment-type-options-section";
import { FacadeOptionsSection, type FacadeOptionData } from "./facade-options-section";
import {
  CurrencyOptionsSection,
  type CurrencyOptionData,
} from "./currency-options-section";

const ROLE_OPTIONS = ["YONETICI", "FINANS", "SATIS"] as const;
type Role = (typeof ROLE_OPTIONS)[number];

// WhatsApp numbers are restricted to FINANS/YONETICI (see admin/actions.ts) —
// SATIS is intentionally excluded from this select, unlike ROLE_OPTIONS above.
const WHATSAPP_ROLE_OPTIONS = ["FINANS", "YONETICI"] as const;

// Must stay in sync with NotificationEventType in prisma/schema.prisma and
// NOTIFICATION_EVENT_TYPES in admin/actions.ts.
const NOTIFICATION_EVENT_TYPES = [
  "YENI_SATIS",
  "TAHSILAT_EKLENDI",
  "SATIS_IPTAL_EDILDI",
  "KOMISYON_ODENDI",
] as const;
type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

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
  role: Role;
  createdAt: string;
};

type NotificationSettingData = {
  eventType: string;
  enabled: boolean;
};

type CompanyRowData = {
  id: string;
  name: string;
  createdAt: string;
  users: UserRowData[];
  whatsAppNumbers: WhatsAppNumberData[];
  notificationSettings: NotificationSettingData[];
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
  const [state, action] = useActionState(updateCompanyAction, initialState);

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
  const [state, action] = useActionState(updateUserAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Kullanıcı güncellendi.");
      // eslint-disable-next-line react-hooks/set-state-in-effect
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
  const [state, action] = useActionState(removeWhatsAppNumberAction, initialState);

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
      <td className="p-2">
        <Badge variant={entry.role === "FINANS" ? "default" : "outline"}>
          {ROLE_LABELS[entry.role]}
        </Badge>
      </td>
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
  const [state, action] = useActionState(addWhatsAppNumberAction, initialState);
  const [phoneNumber, setPhoneNumber] = useState("");

  useEffect(() => {
    if (state.success) {
      toast.success("Numara eklendi.");
      // eslint-disable-next-line react-hooks/set-state-in-effect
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
      <select name="role" defaultValue="FINANS" className={selectClassName}>
        {WHATSAPP_ROLE_OPTIONS.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABELS[r]}
          </option>
        ))}
      </select>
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
              <th className="p-2 font-medium">Rol</th>
              <th className="p-2 font-medium">Eklenme</th>
              <th className="p-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {numbers.length === 0 && (
              <tr>
                <td colSpan={4} className="p-3 text-center text-muted-foreground">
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

function NotificationToggleButton({ enabled }: { enabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      size="sm"
      variant={enabled ? "default" : "outline"}
      disabled={pending}
    >
      {pending ? "Kaydediliyor..." : enabled ? "Açık" : "Kapalı"}
    </Button>
  );
}

function NotificationToggleRow({
  companyId,
  eventType,
  enabled,
  secret,
  onChanged,
}: {
  companyId: string;
  eventType: NotificationEventType;
  enabled: boolean;
  secret: string;
  onChanged: () => void;
}) {
  const [state, action] = useActionState(toggleNotificationSettingAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Bildirim ayarı güncellendi.");
      onChanged();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={action} className="flex items-center justify-between gap-2 p-2">
      <input type="hidden" name="secret" value={secret} />
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="eventType" value={eventType} />
      {/* Submitting toggles to the opposite of the current state. */}
      <input type="hidden" name="enabled" value={(!enabled).toString()} />
      <span className="text-sm">{NOTIFICATION_EVENT_LABELS[eventType]}</span>
      <NotificationToggleButton enabled={enabled} />
    </form>
  );
}

function NotificationSettingsSection({
  companyId,
  settings,
  secret,
}: {
  companyId: string;
  settings: NotificationSettingData[];
  secret: string;
}) {
  const router = useRouter();

  // A missing row means the event is enabled (default on) — rows are only
  // created the first time an event is toggled (see prisma/schema.prisma).
  const isEnabled = (eventType: NotificationEventType) =>
    settings.find((s) => s.eventType === eventType)?.enabled ?? true;

  return (
    <div className="mt-4">
      <h4 className="mb-2 text-sm font-medium">Bildirim Ayarları</h4>
      <div className="divide-y rounded border">
        {NOTIFICATION_EVENT_TYPES.map((eventType) => (
          <NotificationToggleRow
            key={eventType}
            companyId={companyId}
            eventType={eventType}
            enabled={isEnabled(eventType)}
            secret={secret}
            onChanged={() => router.refresh()}
          />
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Açık olan olaylar şirketin WhatsApp numaralarına bildirim gönderir.
      </p>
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
      <NotificationSettingsSection
        companyId={company.id}
        settings={company.notificationSettings}
        secret={secret}
      />
    </div>
  );
}

export function AdminClient({
  secret,
  companies,
  expenseItems,
  apartmentTypes,
  facadeOptions,
  currencyOptions,
}: {
  secret: string;
  companies: CompanyRowData[];
  expenseItems: ExpenseItemData[];
  apartmentTypes: ApartmentTypeOptionData[];
  facadeOptions: FacadeOptionData[];
  currencyOptions: CurrencyOptionData[];
}) {
  const router = useRouter();
  const [companyState, companyAction] = useActionState(createCompanyAction, initialState);
  const [userState, userAction] = useActionState(createUserAction, initialState);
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
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">FORA Admin</h1>
          <a href={`/admin/logs?secret=${encodeURIComponent(secret)}`}>
            <Button type="button" variant="outline" size="sm">
              Denetim Kayıtları
            </Button>
          </a>
        </div>

        <section className="space-y-4">
          <h2 className="text-base font-semibold">Şirketler ({companies.length})</h2>
          {companies.length === 0 && (
            <p className="text-sm text-muted-foreground">Henüz şirket yok.</p>
          )}
          {companies.map((c) => (
            <CompanySection key={c.id} company={c} secret={secret} />
          ))}
        </section>

        <ExpenseItemsSection items={expenseItems} secret={secret} />

        <ApartmentTypeOptionsSection items={apartmentTypes} secret={secret} />

        <FacadeOptionsSection items={facadeOptions} secret={secret} />

        <CurrencyOptionsSection items={currencyOptions} secret={secret} />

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
