"use client";

import { Fragment, useCallback, useEffect, useState, useTransition } from "react";
import {
  ScrollText,
  Download,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  CalendarRange,
  CalendarClock,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { AUDIT_ACTION_LABELS, AUDIT_ENTITY_TYPE_LABELS, ROLE_LABELS } from "@/lib/labels";
import { fetchCompanyAuditLogs, type CompanyAuditLogRow } from "./actions";

type UserOption = { id: string; name: string };
type Summary = { today: number; week: number; month: number };

const ALL = "__all__";
const ACTION_OPTIONS = Object.keys(AUDIT_ACTION_LABELS);

const RED_ACTIONS = new Set(["DELETE", "SALE_CANCELLED", "USER_DEACTIVATED"]);
const GREEN_ACTIONS = new Set([
  "CREATE",
  "USER_CREATED",
  "COLLECTION_ADDED",
  "COMMISSION_PAID",
  "IMPORT",
  "WHATSAPP_NUMBER_ADDED",
]);
const BLUE_ACTIONS = new Set(["UPDATE", "PASSWORD_CHANGED", "LOGO_UPLOADED"]);

function actionBadgeClass(action: string) {
  if (RED_ACTIONS.has(action)) return "bg-red-500/10 text-red-600 dark:text-red-400";
  if (GREEN_ACTIONS.has(action))
    return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  if (BLUE_ACTIONS.has(action)) return "bg-blue-500/10 text-blue-600 dark:text-blue-400";
  return "";
}

function toDateParam(d: Date | undefined) {
  return d ? d.toISOString().slice(0, 10) : "";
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

function SummaryCard({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: number;
}) {
  return (
    <div className="card-surface flex items-center gap-3 p-4">
      <div className="icon-chip">
        <Icon className="h-4.5 w-4.5 text-primary" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold">{value}</p>
      </div>
    </div>
  );
}

export function LogKayitlariClient({
  users,
  summary,
}: {
  users: UserOption[];
  summary: Summary;
}) {
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState("");
  const [from, setFrom] = useState<Date | undefined>(undefined);
  const [to, setTo] = useState<Date | undefined>(undefined);
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<CompanyAuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const dateFrom = toDateParam(from);
  const dateTo = toDateParam(to);

  const load = useCallback(() => {
    startTransition(async () => {
      const result = await fetchCompanyAuditLogs({
        userId: userId || undefined,
        action: action || undefined,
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
      setPageSize(result.pageSize);
    });
  }, [userId, action, dateFrom, dateTo, page]);

  useEffect(() => {
    load();
  }, [load]);

  function updateFilter<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setPage(1);
    };
  }

  function clearFilters() {
    setUserId("");
    setAction("");
    setFrom(undefined);
    setTo(undefined);
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const exportUrl = (() => {
    const params = new URLSearchParams();
    if (userId) params.set("userId", userId);
    if (action) params.set("action", action);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    return `/api/log-kayitlari/disa-aktar?${params.toString()}`;
  })();

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />

      <FadeIn>
        <PageHeader
          icon={ScrollText}
          title="Log Kayıtları"
          description="Firmanızda yapılan tüm işlemlerin denetim kayıtları."
          actions={
            <a href={exportUrl}>
              <Button variant="outline">
                <Download className="h-4 w-4" />
                Excel İle Dışarı Aktar
              </Button>
            </a>
          }
        />
      </FadeIn>

      <FadeIn delay={0.05} className="relative z-10 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <SummaryCard icon={CalendarDays} label="Bugün" value={summary.today} />
        <SummaryCard icon={CalendarRange} label="Bu Hafta" value={summary.week} />
        <SummaryCard icon={CalendarClock} label="Bu Ay" value={summary.month} />
      </FadeIn>

      <FadeIn delay={0.08} className="relative z-10 card-surface p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Kişi</span>
            <Select
              value={userId || ALL}
              onValueChange={(v) => updateFilter(setUserId)(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v ? "Tümü" : users.find((u) => u.id === v)?.name ?? v
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">İşlem Türü</span>
            <Select
              value={action || ALL}
              onValueChange={(v) => updateFilter(setAction)(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v ? "Tümü" : AUDIT_ACTION_LABELS[v] ?? v
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {ACTION_OPTIONS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {AUDIT_ACTION_LABELS[a]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Başlangıç Tarihi</span>
            <DatePicker value={from} onChange={updateFilter(setFrom)} placeholder="Başlangıç" />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Bitiş Tarihi</span>
            <DatePicker value={to} onChange={updateFilter(setTo)} placeholder="Bitiş" />
          </div>

          <div className="flex min-w-0 flex-col justify-end">
            <Button variant="outline" onClick={clearFilters}>
              Temizle
            </Button>
          </div>
        </div>
      </FadeIn>

      {error && <p className="relative z-10 text-sm text-destructive">{error}</p>}

      <FadeIn delay={0.14} className="relative z-10 card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tarih</TableHead>
              <TableHead>Kullanıcı</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead>İşlem</TableHead>
              <TableHead>Kayıt Türü</TableHead>
              <TableHead>Detay</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>
                  {isPending ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Yükleniyor...
                    </p>
                  ) : (
                    <EmptyState
                      icon={ScrollText}
                      title="Kayıt bulunamadı"
                      description="Seçili filtrelere uyan bir log kaydı bulunmuyor."
                    />
                  )}
                </TableCell>
              </TableRow>
            )}
            {rows.map((row) => (
              <Fragment key={row.id}>
                <TableRow
                  className="cursor-pointer hover:bg-muted/50"
                  onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}
                >
                  <TableCell className="whitespace-nowrap">
                    {new Date(row.createdAt).toLocaleString("tr-TR")}
                  </TableCell>
                  <TableCell className="font-medium">
                    {row.userName ?? row.userEmail ?? "—"}
                  </TableCell>
                  <TableCell>
                    {row.userRole ? ROLE_LABELS[row.userRole] ?? row.userRole : "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className={cn(actionBadgeClass(row.action))}>
                      {AUDIT_ACTION_LABELS[row.action] ?? row.action}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {AUDIT_ENTITY_TYPE_LABELS[row.entityType] ?? row.entityType}
                  </TableCell>
                  <TableCell className="whitespace-normal text-muted-foreground">
                    {row.entityName ?? "—"}
                  </TableCell>
                </TableRow>
                {expandedId === row.id && (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <div className="grid grid-cols-1 gap-3 rounded bg-muted/30 p-3 sm:grid-cols-2">
                        <DiffBlock title="Önceki Değerler" value={row.oldValues} />
                        <DiffBlock title="Yeni Değerler" value={row.newValues} />
                        <DiffBlock title="Ek Bilgi" value={row.metadata} />
                        {row.oldValues == null &&
                          row.newValues == null &&
                          row.metadata == null && (
                            <p className="text-xs text-muted-foreground sm:col-span-2">
                              Bu kayıt için detay bilgisi bulunmuyor.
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
      </FadeIn>

      <div className="relative z-10 flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Sayfa {page} / {totalPages} — Toplam {total} kayıt
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
            Önceki
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Sonraki
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
