"use client";

import { Fragment, useCallback, useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AUDIT_ACTION_LABELS, AUDIT_ENTITY_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { fetchAuditLogs, type AuditLogRow } from "./actions";

const ACTION_OPTIONS = Object.keys(AUDIT_ACTION_LABELS);
const ENTITY_TYPE_OPTIONS = Object.keys(AUDIT_ENTITY_TYPE_LABELS);
const REFRESH_INTERVAL_MS = 30_000;
const selectClassName =
  "border-input flex h-9 rounded-md border bg-transparent px-2 text-sm shadow-xs";

type CompanyOption = { id: string; name: string };

function summaryFor(row: AuditLogRow): string {
  const actionLabel = AUDIT_ACTION_LABELS[row.action] ?? row.action;
  const entityLabel = AUDIT_ENTITY_TYPE_LABELS[row.entityType] ?? row.entityType;
  return row.entityName ? `${entityLabel} "${row.entityName}" — ${actionLabel}` : `${entityLabel} — ${actionLabel}`;
}

function DiffBlock({ title, value }: { title: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-muted-foreground">{title}</p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded bg-background p-2 text-xs">
        {JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

export function LogsClient({
  secret,
  companies,
}: {
  secret: string;
  companies: CompanyOption[];
}) {
  const [companyId, setCompanyId] = useState("");
  const [userQuery, setUserQuery] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const load = useCallback(() => {
    startTransition(async () => {
      const result = await fetchAuditLogs(secret, {
        companyId: companyId || undefined,
        userQuery: userQuery || undefined,
        action: action || undefined,
        entityType: entityType || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setError(null);
      setRows(result.rows);
      setTotal(result.total);
    });
  }, [secret, companyId, userQuery, action, entityType, dateFrom, dateTo, page]);

  useEffect(() => {
    load();
  }, [load]);

  // Real-time view: re-fetch on an interval so new activity shows up without
  // a manual reload. Filter/page changes above already re-fetch immediately.
  useEffect(() => {
    const id = setInterval(load, REFRESH_INTERVAL_MS);
    return () => clearInterval(id);
  }, [load]);

  function updateFilter(setter: (value: string) => void) {
    return (value: string) => {
      setter(value);
      setPage(1);
    };
  }

  const pageCount = Math.max(1, Math.ceil(total / 50));

  const exportUrl = (() => {
    const params = new URLSearchParams({ secret });
    if (companyId) params.set("companyId", companyId);
    if (userQuery) params.set("userQuery", userQuery);
    if (action) params.set("action", action);
    if (entityType) params.set("entityType", entityType);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    return `/api/admin/logs/export?${params.toString()}`;
  })();

  return (
    <div className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">Denetim Kayıtları</h1>
          <a href={`/admin?secret=${encodeURIComponent(secret)}`}>
            <Button type="button" variant="ghost" size="sm">
              Admin Paneline Dön
            </Button>
          </a>
        </div>

        <div className="flex flex-wrap items-end gap-3 rounded border p-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Şirket</label>
            <select
              value={companyId}
              onChange={(e) => updateFilter(setCompanyId)(e.target.value)}
              className={selectClassName}
            >
              <option value="">Tümü</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">
              Kullanıcı (e-posta)
            </label>
            <Input
              value={userQuery}
              onChange={(e) => updateFilter(setUserQuery)(e.target.value)}
              className="h-9 w-[200px]"
              placeholder="ornek@sirket.com"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">İşlem</label>
            <select
              value={action}
              onChange={(e) => updateFilter(setAction)(e.target.value)}
              className={selectClassName}
            >
              <option value="">Tümü</option>
              {ACTION_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {AUDIT_ACTION_LABELS[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Varlık Türü</label>
            <select
              value={entityType}
              onChange={(e) => updateFilter(setEntityType)(e.target.value)}
              className={selectClassName}
            >
              <option value="">Tümü</option>
              {ENTITY_TYPE_OPTIONS.map((t) => (
                <option key={t} value={t}>
                  {AUDIT_ENTITY_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Başlangıç</label>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => updateFilter(setDateFrom)(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Bitiş</label>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => updateFilter(setDateTo)(e.target.value)}
              className="h-9"
            />
          </div>
          <a href={exportUrl}>
            <Button type="button" variant="outline" size="sm">
              Excel&apos;e Aktar
            </Button>
          </a>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="overflow-x-auto rounded border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Zaman</TableHead>
                <TableHead>Şirket</TableHead>
                <TableHead>Kullanıcı</TableHead>
                <TableHead>İşlem</TableHead>
                <TableHead>Varlık</TableHead>
                <TableHead>Özet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    {isPending ? "Yükleniyor..." : "Kayıt bulunamadı."}
                  </TableCell>
                </TableRow>
              )}
              {rows.map((row) => (
                <Fragment key={row.id}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}
                  >
                    <TableCell>{new Date(row.createdAt).toLocaleString("tr-TR")}</TableCell>
                    <TableCell>{row.companyName ?? "—"}</TableCell>
                    <TableCell>
                      {row.userEmail ?? "—"}
                      {row.userRole ? ` (${ROLE_LABELS[row.userRole] ?? row.userRole})` : ""}
                    </TableCell>
                    <TableCell>{AUDIT_ACTION_LABELS[row.action] ?? row.action}</TableCell>
                    <TableCell>{AUDIT_ENTITY_TYPE_LABELS[row.entityType] ?? row.entityType}</TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {summaryFor(row)}
                    </TableCell>
                  </TableRow>
                  {expandedId === row.id && (
                    <TableRow>
                      <TableCell colSpan={6}>
                        <div className="grid grid-cols-1 gap-3 rounded bg-muted/30 p-3 sm:grid-cols-2">
                          <DiffBlock title="Önceki Değerler" value={row.oldValues} />
                          <DiffBlock title="Yeni Değerler" value={row.newValues} />
                          <DiffBlock title="Ek Bilgi" value={row.metadata} />
                          {row.ipAddress && (
                            <p className="text-xs text-muted-foreground sm:col-span-2">
                              IP: {row.ipAddress}
                            </p>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="flex items-center justify-between text-sm">
          <p className="text-muted-foreground">{total} kayıt</p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Önceki
            </Button>
            <span>
              {page} / {pageCount}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            >
              Sonraki
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
