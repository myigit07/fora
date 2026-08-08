"use client";

import { format } from "date-fns";
import { tr } from "date-fns/locale";
import { History } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";

export type CustomerNoteEntry = {
  id: string;
  content: string;
  createdAt: string;
  createdByName: string;
};

function formatTimestamp(iso: string): string {
  return format(new Date(iso), "dd MMMM yyyy HH:mm", { locale: tr });
}

export function NoteHistoryDialog({
  open,
  onOpenChange,
  notes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notes: CustomerNoteEntry[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Müşteri Not Tarihçesi</DialogTitle>
        </DialogHeader>

        {notes.length === 0 ? (
          <EmptyState
            icon={History}
            title="Henüz not eklenmemiş"
            description="Bu müşteri için kaydedilmiş bir not bulunmuyor."
          />
        ) : (
          <ol className="space-y-3">
            {notes.map((note) => (
              <li
                key={note.id}
                className="rounded-lg border bg-muted/20 p-3 text-sm"
              >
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
  );
}
