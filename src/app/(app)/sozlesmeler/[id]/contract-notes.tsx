"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { History, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { addContractNote } from "./actions";

export type ContractNoteEntry = {
  id: string;
  content: string;
  createdAt: string;
  createdByName: string;
};

const formatTimestamp = (iso: string) => format(new Date(iso), "dd MMMM yyyy HH:mm", { locale: tr });

// Sözleşme Kartı "Sözleşme Notu" — Müşteri/Daire/Acente notlarıyla aynı davranış:
// güncel not = en son kayıt, eskiler "Sözleşme Not Tarihçesi"nde; yeni not eskisinin
// üzerine yazmaz. canNote = note.add (tüm roller); iptal edilmiş sözleşmede de açık.
export function ContractNotes({
  contractId,
  notes,
  canNote,
}: {
  contractId: string;
  notes: ContractNoteEntry[];
  canNote: boolean;
}) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const current = notes[0] ?? null;

  async function handleAdd() {
    const text = content.trim();
    if (!text) {
      toast.error("Not içeriği boş olamaz.");
      return;
    }
    setSaving(true);
    const result = await addContractNote(contractId, { content: text });
    setSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Not kaydedildi.");
    setContent("");
    router.refresh();
  }

  return (
    <section className="card-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <StickyNote className="h-4 w-4" />
          Sözleşme Notu
        </h2>
        <Button type="button" variant="outline" size="sm" onClick={() => setHistoryOpen(true)}>
          <History className="h-4 w-4" />
          Sözleşme Not Tarihçesi
        </Button>
      </div>

      {current ? (
        <div className="rounded-lg border bg-muted/20 p-3 text-sm">
          <p className="whitespace-pre-wrap break-words">{current.content}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{formatTimestamp(current.createdAt)}</span>
            <span aria-hidden>•</span>
            <span>{current.createdByName}</span>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Henüz not eklenmemiş.</p>
      )}

      {canNote && (
        <div className="mt-3 space-y-2">
          <Textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Yeni not ekleyin. Kaydettiğinizde mevcut not tarihçeye eklenir."
            rows={3}
            disabled={saving}
          />
          <Button type="button" onClick={handleAdd} disabled={saving} loading={saving}>
            {saving ? "Kaydediliyor..." : "Notu Kaydet"}
          </Button>
        </div>
      )}

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Sözleşme Not Tarihçesi</DialogTitle>
          </DialogHeader>
          {notes.length === 0 ? (
            <EmptyState
              icon={History}
              title="Henüz not eklenmemiş"
              description="Bu sözleşme için kaydedilmiş bir not bulunmuyor."
            />
          ) : (
            <ol className="space-y-3">
              {notes.map((note) => (
                <li key={note.id} className="rounded-lg border bg-muted/20 p-3 text-sm">
                  <p className="whitespace-pre-wrap break-words">{note.content}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span>{formatTimestamp(note.createdAt)}</span>
                    <span aria-hidden>•</span>
                    <span>{note.createdByName}</span>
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
