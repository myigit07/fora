import { computeAuditChanges, type AuditChange } from "@/lib/audit-log-display";

function ChangeRow({ change }: { change: AuditChange }) {
  const hasBoth = change.oldValue !== null && change.newValue !== null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
      <dt className="font-medium text-muted-foreground">{change.label}:</dt>
      <dd className="flex flex-wrap items-baseline gap-x-1.5">
        {hasBoth ? (
          <>
            <span className="text-muted-foreground line-through decoration-muted-foreground/60">
              {change.oldValue}
            </span>
            <span aria-hidden className="text-muted-foreground">
              →
            </span>
            <span className="font-medium">{change.newValue}</span>
          </>
        ) : (
          <span>{change.newValue ?? change.oldValue}</span>
        )}
      </dd>
    </div>
  );
}

function ChangeGroup({ title, changes }: { title: string; changes: AuditChange[] }) {
  if (changes.length === 0) return null;
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-muted-foreground">{title}</p>
      <dl className="space-y-1 rounded bg-background p-2.5">
        {changes.map((c) => (
          <ChangeRow key={c.field} change={c} />
        ))}
      </dl>
    </div>
  );
}

/**
 * Bir audit log satırının genişletilmiş detay görünümü: old/new JSON'ı ham
 * göstermek yerine Türkçe etiketli "Alan: Eski → Yeni" satırlarına çevirir.
 */
export function AuditLogChanges({
  oldValues,
  newValues,
  metadata,
}: {
  oldValues: unknown;
  newValues: unknown;
  metadata: unknown;
}) {
  const changes = computeAuditChanges(oldValues, newValues);
  const metadataEntries = computeAuditChanges(null, metadata);

  if (changes.length === 0 && metadataEntries.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        Bu kayıt için detay bilgisi bulunmuyor.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <ChangeGroup title="Değişiklikler" changes={changes} />
      <ChangeGroup title="Ek Bilgi" changes={metadataEntries} />
    </div>
  );
}
