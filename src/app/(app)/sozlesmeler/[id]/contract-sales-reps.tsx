"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { toast } from "sonner";
import { History, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Combobox } from "@/components/combobox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addCurrentSalesRep, removeCurrentSalesRep } from "./actions";

type RepPerson = { id: string; name: string; isActive: boolean };

export type SalesRepHistoryEntry = {
  id: string;
  userName: string;
  action: "ADDED" | "REMOVED";
  changedByName: string;
  changedAt: string;
};

function formatTimestamp(iso: string): string {
  return format(new Date(iso), "dd MMMM yyyy HH:mm", { locale: tr });
}

function RepChip({
  person,
  onRemove,
  removeDisabledReason,
  busy,
}: {
  person: RepPerson;
  onRemove?: () => void;
  removeDisabledReason?: string;
  busy?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 py-1 pl-3 pr-1.5 text-sm font-medium">
      {person.name}
      {!person.isActive && (
        <span className="text-xs font-normal text-muted-foreground">(pasif)</span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          disabled={busy || !!removeDisabledReason}
          title={removeDisabledReason ?? `${person.name} çıkar`}
          aria-label={`${person.name} çıkar`}
          className="rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </span>
  );
}

// Sözleşme Kartı — İlk (salt-okunur) + Güncel (ekle/çıkar) Satış Temsilcisi(leri)
// ve Güncel'in append-only tarihçesi. Kurallar sunucuda da uygulanır (actions.ts):
// yalnız aktif kullanıcı eklenir, en az bir Güncel kalır, iptalli sözleşmede kapalı.
export function ContractSalesReps({
  contractId,
  initial,
  current,
  history,
  activeUsers,
  canWrite,
}: {
  contractId: string;
  initial: RepPerson[];
  current: RepPerson[];
  history: SalesRepHistoryEntry[];
  // Firmanın aktif kullanıcıları — "Ekle" listesi (zaten Güncel olanlar hariç tutulur).
  activeUsers: { id: string; name: string }[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const addable = activeUsers.filter((u) => !current.some((c) => c.id === u.id));
  const onlyOne = current.length <= 1;

  async function handleAdd(userId: string) {
    if (!userId) return;
    setBusy(true);
    const result = await addCurrentSalesRep(contractId, userId);
    setBusy(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Güncel Satış Temsilcisi eklendi.");
    router.refresh();
  }

  async function handleRemove(person: RepPerson) {
    setBusy(true);
    const result = await removeCurrentSalesRep(contractId, person.id);
    setBusy(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`${person.name} Güncel Satış Temsilcisi listesinden çıkarıldı.`);
    router.refresh();
  }

  return (
    <section className="card-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <UserRound className="h-4 w-4" />
          Satış Temsilcileri
        </h2>
        <Button type="button" variant="ghost" size="sm" onClick={() => setHistoryOpen(true)}>
          <History className="h-4 w-4" />
          Tarihçe
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="mb-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">İlk Satış Temsilcisi</span>{" "}
            <span className="text-[11px]">(Sözleşmeyi yapan temsilci)</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {initial.length === 0 ? (
              <span className="text-sm text-muted-foreground">—</span>
            ) : (
              initial.map((p) => <RepChip key={p.id} person={p} />)
            )}
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-medium text-foreground">Güncel Satış Temsilcisi</p>
          <div className="flex flex-wrap items-center gap-2">
            {current.length === 0 ? (
              <span className="text-sm text-muted-foreground">—</span>
            ) : (
              current.map((p) => (
                <RepChip
                  key={p.id}
                  person={p}
                  busy={busy}
                  onRemove={canWrite ? () => handleRemove(p) : undefined}
                  removeDisabledReason={
                    onlyOne ? "En az bir Güncel Satış Temsilcisi kalmalıdır." : undefined
                  }
                />
              ))
            )}
          </div>
          {canWrite && (
            <div className="mt-2 max-w-xs">
              <Combobox
                options={addable.map((u) => ({ value: u.id, label: u.name }))}
                value=""
                onChange={handleAdd}
                disabled={busy}
                placeholder="Temsilci ekle"
                searchPlaceholder="Kullanıcı ara..."
                emptyText="Eklenecek aktif kullanıcı yok."
              />
            </div>
          )}
        </div>
      </div>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Güncel Satış Temsilcisi Tarihçesi</DialogTitle>
          </DialogHeader>
          {history.length === 0 ? (
            <EmptyState
              icon={History}
              title="Henüz kayıt yok"
              description="Bu sözleşme için Güncel Satış Temsilcisi değişikliği kaydedilmemiş."
            />
          ) : (
            <ol className="space-y-3">
              {history.map((h) => (
                <li key={h.id} className="rounded-lg border bg-muted/20 p-3 text-sm">
                  <div className="flex items-center gap-2">
                    <Badge variant={h.action === "ADDED" ? "success" : "danger"}>
                      {h.action === "ADDED" ? "Eklendi" : "Çıkarıldı"}
                    </Badge>
                    <span className="font-medium">{h.userName}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{formatTimestamp(h.changedAt)}</span>
                    <span aria-hidden>•</span>
                    <span>{h.changedByName}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
