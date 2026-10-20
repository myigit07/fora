"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS, NOTIFICATION_EVENT_LABELS } from "@/lib/labels";
import {
  updateCompanyAction,
  updateUserAction,
  endAllUserSessionsAction,
  addWhatsAppNumberAction,
  removeWhatsAppNumberAction,
  assignWhatsAppNumberUserAction,
  toggleNotificationSettingAction,
  type AdminActionState,
} from "../../actions";
import { ExpenseItemsSection, type ExpenseItemData } from "../../expense-items-section";
import {
  ApartmentTypeOptionsSection,
  type ApartmentTypeOptionData,
} from "../../apartment-type-options-section";
import { FacadeOptionsSection, type FacadeOptionData } from "../../facade-options-section";
import {
  CurrencyOptionsSection,
  type CurrencyOptionData,
} from "../../currency-options-section";
import {
  ApartmentFeatureOptionsSection,
  type ApartmentFeatureOptionData,
} from "../../apartment-feature-options-section";
import {
  SiteFeatureOptionsSection,
  type SiteFeatureOptionData,
} from "../../site-feature-options-section";
import {
  StoreFeatureOptionsSection,
  type StoreFeatureOptionData,
} from "../../store-feature-options-section";

const ROLE_OPTIONS = ["YONETICI", "FINANS", "SATIS"] as const;
type Role = (typeof ROLE_OPTIONS)[number];

// Must stay in sync with NotificationEventType in prisma/schema.prisma.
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

// A number belongs to one user of the company; the bot serves it only while that
// user is active and not SATIS (status/role read live — src/lib/whatsapp-access.ts).
type WhatsAppNumberData = {
  id: string;
  phoneNumber: string;
  user: { id: string; name: string; role: Role; isActive: boolean } | null;
  createdAt: string;
};

// Users a number may be linked to: active, never SATIS.
function linkableUsers(users: UserRowData[]) {
  return users.filter((u) => u.isActive && u.role !== "SATIS");
}

function whatsAppStatus(entry: WhatsAppNumberData): { label: string; variant: "success" | "neutral" | "outline" } {
  if (!entry.user) return { label: "Bağlı değil — yanıt verilmez", variant: "outline" };
  if (!entry.user.isActive) return { label: "Kullanıcı pasif — yanıt verilmez", variant: "neutral" };
  if (entry.user.role === "SATIS") return { label: "Satış rolü — yanıt verilmez", variant: "neutral" };
  return { label: "Aktif", variant: "success" };
}

type NotificationSettingData = {
  eventType: string;
  enabled: boolean;
};

type CompanyData = {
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
  variant,
}: {
  label: string;
  pendingLabel: string;
  size?: "sm" | "default";
  variant?: "ghost";
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size={size} variant={variant} disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

function CompanyNameEditor({
  company,
  onSaved,
  onCancel,
}: {
  company: CompanyData;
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
      <input type="hidden" name="companyId" value={company.id} />
      <Input name="name" defaultValue={company.name} className="h-8 max-w-xs" required />
      <SubmitButton label="Kaydet" pendingLabel="Kaydediliyor..." size="sm" />
      <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
        İptal
      </Button>
    </form>
  );
}

// Ends every session of the user on every device; they can log in again at once.
function EndSessionsButton({ userId }: { userId: string }) {
  const [state, action] = useActionState(endAllUserSessionsAction, initialState);

  useEffect(() => {
    if (state.success) {
      toast.success("Kullanıcının tüm oturumları sonlandırıldı.");
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state]);

  return (
    <form action={action} className="inline">
      <input type="hidden" name="userId" value={userId} />
      <SubmitButton
        label="Tüm oturumları sonlandır"
        pendingLabel="Sonlandırılıyor..."
        size="sm"
        variant="ghost"
      />
    </form>
  );
}

function UserRowItem({ user, onChanged }: { user: UserRowData; onChanged: () => void }) {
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
            <input type="hidden" name="userId" value={user.id} />
            <Input
              name="name"
              defaultValue={user.name}
              placeholder="Ad Soyad"
              className="h-8 w-40"
              required
            />
            <Input
              name="email"
              type="email"
              defaultValue={user.email}
              placeholder="E-posta"
              className="h-8 w-52"
              required
            />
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
            <Input
              name="password"
              type="password"
              placeholder="Yeni şifre (opsiyonel)"
              className="h-8 w-44"
              autoComplete="new-password"
            />
            <Input
              name="passwordConfirm"
              type="password"
              placeholder="Yeni şifre (tekrar)"
              className="h-8 w-44"
              autoComplete="new-password"
            />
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
        <Badge variant={user.isActive ? "success" : "neutral"}>
          {user.isActive ? "Aktif" : "Pasif"}
        </Badge>
      </td>
      <td className="p-2 text-right">
        <EndSessionsButton userId={user.id} />
        <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Düzenle
        </Button>
      </td>
    </tr>
  );
}

function UsersSection({
  companyId,
  users,
  onChanged,
}: {
  companyId: string;
  users: UserRowData[];
  onChanged: () => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Kullanıcılar ({users.length})</h2>
        <Link href={`/admin/users/new?companyId=${encodeURIComponent(companyId)}`}>
          <Button type="button" size="sm" variant="outline">
            Kullanıcı Oluştur
          </Button>
        </Link>
      </div>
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
              <UserRowItem key={u.id} user={u} onChanged={onChanged} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function WhatsAppNumberRow({
  entry,
  users,
  onChanged,
}: {
  entry: WhatsAppNumberData;
  users: UserRowData[];
  onChanged: () => void;
}) {
  const [state, action] = useActionState(removeWhatsAppNumberAction, initialState);
  const [assignState, assignAction] = useActionState(assignWhatsAppNumberUserAction, initialState);
  const status = whatsAppStatus(entry);
  const candidates = linkableUsers(users);

  useEffect(() => {
    if (state.success) {
      toast.success("Numara kaldırıldı.");
      onChanged();
    } else if (state.error) {
      toast.error(state.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (assignState.success) {
      toast.success("Numara kullanıcıya atandı.");
      onChanged();
    } else if (assignState.error) {
      toast.error(assignState.error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignState]);

  return (
    <tr className="border-t">
      <td className="p-2 font-mono">{entry.phoneNumber}</td>
      <td className="p-2">
        {entry.user ? (
          <span>
            {entry.user.name} <span className="text-muted-foreground">({ROLE_LABELS[entry.user.role]})</span>
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="p-2">
        <Badge variant={status.variant}>{status.label}</Badge>
      </td>
      <td className="p-2">
        <form action={assignAction} className="flex items-center gap-1.5">
          <input type="hidden" name="id" value={entry.id} />
          <select name="userId" defaultValue="" className={selectClassName} required>
            <option value="" disabled>
              Kullanıcıya ata…
            </option>
            {candidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({ROLE_LABELS[u.role]})
              </option>
            ))}
          </select>
          <SubmitButton label="Ata" pendingLabel="Atanıyor..." size="sm" />
        </form>
      </td>
      <td className="p-2 text-muted-foreground">
        {new Date(entry.createdAt).toLocaleDateString("tr-TR")}
      </td>
      <td className="p-2 text-right">
        <form action={action}>
          <input type="hidden" name="id" value={entry.id} />
          <SubmitButton label="Sil" pendingLabel="Siliniyor..." size="sm" />
        </form>
      </td>
    </tr>
  );
}

function AddWhatsAppNumberForm({
  companyId,
  users,
  onAdded,
}: {
  companyId: string;
  users: UserRowData[];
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
      <input type="hidden" name="companyId" value={companyId} />
      <Input
        name="phoneNumber"
        placeholder="+905551112233"
        value={phoneNumber}
        onChange={(e) => setPhoneNumber(e.target.value)}
        className="h-8 max-w-[180px]"
        required
      />
      <select name="userId" defaultValue="" className={selectClassName} required>
        <option value="" disabled>
          Kullanıcı seçin…
        </option>
        {linkableUsers(users).map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} ({ROLE_LABELS[u.role]})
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
  users,
}: {
  companyId: string;
  numbers: WhatsAppNumberData[];
  users: UserRowData[];
}) {
  const router = useRouter();

  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Telefon Numaraları</h2>
      <p className="text-xs text-muted-foreground">
        Her numara bir kullanıcıya bağlıdır; asistan yalnız bağlı kullanıcı aktif ve Satış rolünde
        değilken yanıt verir. Kullanıcı pasifleştirilince erişim hemen kesilir; numara başka bir
        kullanıcıya atanabilir.
      </p>
      <div className="overflow-x-auto rounded border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="p-2 font-medium">Numara</th>
              <th className="p-2 font-medium">Kullanıcı</th>
              <th className="p-2 font-medium">Durum</th>
              <th className="p-2 font-medium">Yeniden ata</th>
              <th className="p-2 font-medium">Eklenme</th>
              <th className="p-2 font-medium" />
            </tr>
          </thead>
          <tbody>
            {numbers.length === 0 && (
              <tr>
                <td colSpan={6} className="p-3 text-center text-muted-foreground">
                  Henüz numara yok.
                </td>
              </tr>
            )}
            {numbers.map((n) => (
              <WhatsAppNumberRow key={n.id} entry={n} users={users} onChanged={() => router.refresh()} />
            ))}
          </tbody>
        </table>
      </div>
      <AddWhatsAppNumberForm companyId={companyId} users={users} onAdded={() => router.refresh()} />
    </section>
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
  onChanged,
}: {
  companyId: string;
  eventType: NotificationEventType;
  enabled: boolean;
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
}: {
  companyId: string;
  settings: NotificationSettingData[];
}) {
  const router = useRouter();

  // A missing row means the event is enabled (default on).
  const isEnabled = (eventType: NotificationEventType) =>
    settings.find((s) => s.eventType === eventType)?.enabled ?? true;

  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold">Bildirim Ayarları</h2>
      <div className="divide-y rounded border">
        {NOTIFICATION_EVENT_TYPES.map((eventType) => (
          <NotificationToggleRow
            key={eventType}
            companyId={companyId}
            eventType={eventType}
            enabled={isEnabled(eventType)}
            onChanged={() => router.refresh()}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Açık olan olaylar şirketin WhatsApp numaralarına bildirim gönderir.
      </p>
    </section>
  );
}

export function CompanyDetailClient({
  company,
  expenseItems,
  apartmentTypes,
  facadeOptions,
  currencyOptions,
  apartmentFeatureOptions,
  siteFeatureOptions,
  storeFeatureOptions,
}: {
  company: CompanyData;
  expenseItems: ExpenseItemData[];
  apartmentTypes: ApartmentTypeOptionData[];
  facadeOptions: FacadeOptionData[];
  currencyOptions: CurrencyOptionData[];
  apartmentFeatureOptions: ApartmentFeatureOptionData[];
  siteFeatureOptions: SiteFeatureOptionData[];
  storeFeatureOptions: StoreFeatureOptionData[];
}) {
  const router = useRouter();
  const [editingName, setEditingName] = useState(false);

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex items-center justify-between">
          <Link href="/admin">
            <Button type="button" variant="ghost" size="sm">
              ← Şirketler
            </Button>
          </Link>
        </div>

        <div>
          {editingName ? (
            <CompanyNameEditor
              company={company}
              onSaved={() => {
                setEditingName(false);
                router.refresh();
              }}
              onCancel={() => setEditingName(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-[-0.017em]">{company.name}</h1>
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
            ID: <span className="font-mono">{company.id}</span> · Oluşturulma:{" "}
            {new Date(company.createdAt).toLocaleDateString("tr-TR")}
          </p>
        </div>

        <UsersSection
          companyId={company.id}
          users={company.users}
          onChanged={() => router.refresh()}
        />

        <WhatsAppSection companyId={company.id} numbers={company.whatsAppNumbers} users={company.users} />

        <NotificationSettingsSection
          companyId={company.id}
          settings={company.notificationSettings}
        />

        <ExpenseItemsSection items={expenseItems} companyId={company.id} />
        <ApartmentTypeOptionsSection items={apartmentTypes} companyId={company.id} />
        <FacadeOptionsSection items={facadeOptions} companyId={company.id} />
        <CurrencyOptionsSection items={currencyOptions} companyId={company.id} />
        <ApartmentFeatureOptionsSection
          items={apartmentFeatureOptions}
          companyId={company.id}
        />
        <SiteFeatureOptionsSection
          items={siteFeatureOptions}
          companyId={company.id}
        />
        <StoreFeatureOptionsSection
          items={storeFeatureOptions}
          companyId={company.id}
        />
      </div>
    </div>
  );
}
