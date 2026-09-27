"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  ReceiptText,
  Building2,
  Search,
  FileText,
  User,
  CalendarDays,
  Banknote,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Spotlight } from "@/components/ui/spotlight";
import { FadeIn } from "@/components/ui/fade-in";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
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
import { DatePicker } from "@/components/ui/date-picker";
import { Money } from "@/components/ui/money";
import { cn } from "@/lib/utils";
import { PERCENT_RANGE_OPTIONS } from "@/lib/sale-filter-options";
import { toRangeStartParam, toRangeEndParam } from "@/lib/date-range";

// One apartment line item (a Sale). Shared by null-contract single rows and by
// the daire lines of a multi-sale contract group.
export type SaleLine = {
  id: string;
  projectName: string;
  // Every buyer of this sale (contract's uniform list) — each rendered as its own
  // link. customerName is the joined display string (kept for fallbacks/exports).
  buyers: { id: string; name: string }[];
  customerName: string;
  apartmentId: string;
  unitNo: string;
  type: string;
  floor: number;
  m2: string;
  contractDate: string;
  salePriceEur: string;
  collectedEur: number;
  currentSalesRepNames: string | null;
  agentName: string | null;
  status: "AKTIF" | "IPTAL";
};

// A display group: a null-contract sale (rendered as a plain single row) or a
// real Contract grouping 1+ apartment lines under one contract number.
export type SaleGroup =
  | { kind: "single"; line: SaleLine }
  | {
      kind: "contract";
      contractId: string;
      contractNumber: string;
      contractDate: string;
      // Faz 5c: cancelled (read-only/archived) contract → shown greyed + "İptal".
      cancelled: boolean;
      lines: SaleLine[];
    };

type Option = { id: string; name: string };

const ALL = "__all__";
const DEBOUNCE_MS = 300;

const TIME_RANGE_OPTIONS = [
  { value: "1", label: "Son 1 Ay" },
  { value: "2", label: "Son 2 Ay" },
  { value: "3", label: "Son 3 Ay" },
  { value: "6", label: "Son 6 Ay" },
  { value: "12", label: "Son 12 Ay" },
  { value: "all", label: "Tüm Zamanlar" },
];

function toDateInputValue(v: string) {
  return v ? new Date(v) : undefined;
}

function collectedPercentOf(line: SaleLine): number {
  const price = Number(line.salePriceEur);
  return price > 0 ? Math.round((line.collectedEur / price) * 100) : 0;
}

// The 11 per-row cells (Müşteri → Durum). Rendered for every row; the leading
// merged "Sözleşme" cell is rendered separately (rowSpan) on a group's first row.
function LineCells({ line }: { line: SaleLine }) {
  const salePrice = Number(line.salePriceEur);
  const collectedPercent = collectedPercentOf(line);
  const remaining = salePrice - line.collectedEur;
  return (
    <>
      <TableCell className="font-medium">
        {line.buyers.length > 0 ? (
          // Each buyer is its OWN link; the Turkish " ve " / ", " joiners between
          // names are plain, non-linked text (see formatBuyerNameList).
          line.buyers.map((b, i) => (
            <span key={b.id}>
              {i > 0 && (
                <span className="font-normal text-muted-foreground">
                  {i === line.buyers.length - 1 ? " ve " : ", "}
                </span>
              )}
              <Link
                href={`/tanimlar/musteriler/${b.id}`}
                className="hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                {b.name}
              </Link>
            </span>
          ))
        ) : (
          <span>{line.customerName || "—"}</span>
        )}
      </TableCell>
      <TableCell>{line.projectName}</TableCell>
      <TableCell>
        <Link
          href={`/tanimlar/daireler/${line.apartmentId}`}
          className="hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {line.unitNo}
        </Link>
      </TableCell>
      <TableCell>{line.type}</TableCell>
      <TableCell>{line.floor}</TableCell>
      <TableCell>{line.m2}</TableCell>
      <TableCell>{line.agentName ?? "Direkt Satış"}</TableCell>
      <TableCell><Money value={salePrice} /></TableCell>
      <TableCell>%{collectedPercent}</TableCell>
      <TableCell><Money value={remaining} /></TableCell>
      <TableCell>
        <Badge variant={line.status === "AKTIF" ? "success" : "danger"}>
          {line.status === "AKTIF" ? "Aktif" : "İptal"}
        </Badge>
      </TableCell>
    </>
  );
}

// The merged, vertically-centered "Sözleşme" cell (icon-accented): contract no,
// Güncel Satış Temsilcisi, Sözleşme Tarihi, and the bold total. rowSpan-s the group.
function ContractCell({
  no,
  rep,
  date,
  total,
  rowSpan,
  thick,
  cancelled,
}: {
  no: string | null;
  rep: string | null;
  date: string;
  total: number;
  rowSpan: number;
  thick: boolean;
  cancelled?: boolean;
}) {
  return (
    <TableCell
      rowSpan={rowSpan}
      className={cn(
        "min-w-[212px] whitespace-normal border-l-2 align-middle",
        cancelled ? "border-l-danger-border bg-danger-bg/40" : "border-l-primary bg-muted/40",
        thick && "border-b-[3px] border-b-muted-foreground/25"
      )}
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2 font-mono text-[13px] font-semibold">
          <FileText className={cn("h-3.5 w-3.5 shrink-0", cancelled ? "text-danger-text" : "text-primary")} />
          <span>{no ?? "—"}</span>
          {cancelled && <Badge variant="danger">İptal</Badge>}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <User className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate" title={rep ?? undefined}>{rep ?? "—"}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <CalendarDays className="h-3.5 w-3.5 shrink-0" />
          <span>{new Date(date).toLocaleDateString("tr-TR")}</span>
        </div>
        <div className="flex items-center gap-2">
          <Banknote className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <Money value={total} className="font-bold" />
        </div>
      </div>
    </TableCell>
  );
}

export function SatislarClient({
  groups,
  total,
  page,
  pageSize,
  projects,
  agents,
  types,
  salesReps,
  canCreate,
  filters,
}: {
  groups: SaleGroup[];
  total: number;
  page: number;
  pageSize: number;
  projects: Option[];
  agents: Option[];
  types: string[];
  salesReps: Option[];
  canCreate: boolean;
  filters: {
    projectId: string;
    agentId: string;
    type: string;
    from: string;
    to: string;
    customer: string;
    unitNo: string;
    showCancelled: boolean;
    percentRange: string;
    sozlesmeNo: string;
    salesRep: string;
    minTutar: string;
    maxTutar: string;
  };
}) {
  const router = useRouter();
  const [projectId, setProjectId] = useState(filters.projectId);
  const [agentId, setAgentId] = useState(filters.agentId);
  const [type, setType] = useState(filters.type);
  const [from, setFrom] = useState<Date | undefined>(toDateInputValue(filters.from));
  const [to, setTo] = useState<Date | undefined>(toDateInputValue(filters.to));
  const [customer, setCustomer] = useState(filters.customer);
  const [unitNo, setUnitNo] = useState(filters.unitNo);
  const [timeRange, setTimeRange] = useState("all");
  const [showCancelled, setShowCancelled] = useState(filters.showCancelled);
  const [percentRange, setPercentRange] = useState(filters.percentRange);
  const [sozlesmeNo, setSozlesmeNo] = useState(filters.sozlesmeNo);
  const [salesRep, setSalesRep] = useState(filters.salesRep);
  const [minTutar, setMinTutar] = useState(filters.minTutar);
  const [maxTutar, setMaxTutar] = useState(filters.maxTutar);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function applyFilters(nextPage = 1) {
    const params = new URLSearchParams();
    if (projectId) params.set("projectId", projectId);
    if (agentId) params.set("agentId", agentId);
    if (type) params.set("type", type);
    if (from) params.set("from", toRangeStartParam(from));
    if (to) params.set("to", toRangeEndParam(to));
    if (customer) params.set("customer", customer);
    if (unitNo) params.set("unitNo", unitNo);
    if (showCancelled) params.set("showCancelled", "1");
    if (percentRange) params.set("percentRange", percentRange);
    if (sozlesmeNo) params.set("sozlesmeNo", sozlesmeNo);
    if (salesRep) params.set("salesRep", salesRep);
    if (minTutar) params.set("minTutar", minTutar);
    if (maxTutar) params.set("maxTutar", maxTutar);
    if (nextPage > 1) params.set("page", String(nextPage));
    router.push(`/satislar?${params.toString()}`);
  }

  function clearFilters() {
    setProjectId("");
    setAgentId("");
    setType("");
    setFrom(undefined);
    setTo(undefined);
    setCustomer("");
    setUnitNo("");
    setTimeRange("all");
    setShowCancelled(false);
    setPercentRange("");
    setSozlesmeNo("");
    setSalesRep("");
    setMinTutar("");
    setMaxTutar("");
    router.push("/satislar");
  }

  function buildExportQuery() {
    const params = new URLSearchParams();
    if (filters.projectId) params.set("projectId", filters.projectId);
    if (filters.agentId) params.set("agentId", filters.agentId);
    if (filters.type) params.set("type", filters.type);
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
    if (filters.customer) params.set("customer", filters.customer);
    if (filters.unitNo) params.set("unitNo", filters.unitNo);
    if (filters.showCancelled) params.set("showCancelled", "1");
    if (filters.percentRange) params.set("percentRange", filters.percentRange);
    if (filters.sozlesmeNo) params.set("sozlesmeNo", filters.sozlesmeNo);
    if (filters.salesRep) params.set("salesRep", filters.salesRep);
    if (filters.minTutar) params.set("minTutar", filters.minTutar);
    if (filters.maxTutar) params.set("maxTutar", filters.maxTutar);
    return params.toString();
  }

  function applyTimeRange(value: string) {
    setTimeRange(value);
    if (value === "all") {
      setFrom(undefined);
      setTo(undefined);
      return;
    }
    const now = new Date();
    const start = new Date(now);
    start.setMonth(start.getMonth() - Number(value));
    setFrom(start);
    setTo(now);
  }

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      applyFilters(1);
    }, DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer, unitNo, sozlesmeNo]);

  const colSpan = 12;

  // Flatten the groups into always-visible rows; a multi-sale contract shares one
  // rowSpan-ning "Sözleşme" cell + a thicker bottom divider marks group boundaries.
  const lastGroup = groups.length - 1;
  const rows = groups.flatMap((group, gi) => {
    const thick = gi < lastGroup;
    const lines = group.kind === "single" ? [group.line] : group.lines;
    const no = group.kind === "single" ? null : group.contractNumber;
    const date =
      group.kind === "single" ? group.line.contractDate : group.contractDate;
    const rep = lines[0].currentSalesRepNames;
    const cancelled = group.kind === "contract" && group.cancelled;
    const groupTotal = lines.reduce((sum, l) => sum + Number(l.salePriceEur), 0);
    // Row-click always goes to the Sözleşme Kartı for a real contract. A legacy
    // null-contract sale (pre-F2, none remain after the F3 reseed) has no contract
    // and the per-sale Satış Kartı route was removed — it stays on the list.
    const target =
      group.kind === "contract"
        ? `/sozlesmeler/${group.contractId}`
        : "/satislar";

    return lines.map((line, i) => {
      const isLast = i === lines.length - 1;
      return (
        <TableRow
          key={line.id}
          className={cn(
            "cursor-pointer",
            cancelled && "text-muted-foreground opacity-60",
            thick && isLast && "border-b-[3px] border-b-muted-foreground/25"
          )}
          onMouseEnter={() => router.prefetch(target)}
          onClick={() => router.push(target)}
        >
          {i === 0 && (
            <ContractCell
              no={no}
              rep={rep}
              date={date}
              total={groupTotal}
              rowSpan={lines.length}
              thick={thick}
              cancelled={cancelled}
            />
          )}
          <LineCells line={line} />
        </TableRow>
      );
    });
  });

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />

      <FadeIn>
        <PageHeader
          icon={Building2}
          title="Satış Sözleşmeleri"
          description="Tüm satış sözleşmelerinizi ve daire kalemlerini görüntüleyin ve filtreleyin."
          actions={
            <>
              <a href={`/api/satislar/disa-aktar?${buildExportQuery()}`}>
                <Button variant="outline">
                  <Download className="h-4 w-4" />
                  Excel İle Dışarı Aktar
                </Button>
              </a>
              {canCreate && (
                <>
                  <Link href="/satislar/ice-aktar">
                    <Button variant="outline">
                      <FileSpreadsheet className="h-4 w-4" />
                      Excel&apos;den İçe Aktar
                    </Button>
                  </Link>
                  <Link href="/satislar/yeni">
                    <Button>
                      <Plus className="h-4 w-4" />
                      Yeni Satış Ekle
                    </Button>
                  </Link>
                </>
              )}
            </>
          }
        />
      </FadeIn>

      <FadeIn delay={0.08} className="relative z-10 card-surface p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Sözleşme No</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={sozlesmeNo}
                onChange={(e) => setSozlesmeNo(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyFilters(1)}
                placeholder="Ara..."
                className="w-full pl-8"
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Müşteri Adı</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={customer}
                onChange={(e) => setCustomer(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyFilters(1)}
                placeholder="Ara..."
                className="w-full pl-8"
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Daire No</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={unitNo}
                onChange={(e) => setUnitNo(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyFilters(1)}
                placeholder="Ara..."
                className="w-full pl-8"
              />
            </div>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Güncel Satış Temsilcisi</span>
            <Select
              value={salesRep || ALL}
              onValueChange={(v) => setSalesRep(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v
                      ? "Tümü"
                      : salesReps.find((r) => r.id === v)?.name ?? v
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {salesReps.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Proje</span>
            <Select
              value={projectId || ALL}
              onValueChange={(v) => setProjectId(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v
                      ? "Tümü"
                      : projects.find((p) => p.id === v)?.name ?? v
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Daire Tipi</span>
            <Select value={type || ALL} onValueChange={(v) => setType(v && v !== ALL ? v : "")}>
              <SelectTrigger className="w-full">
                <SelectValue>{(v: string) => (v === ALL || !v ? "Tümü" : v)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {types.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Acente</span>
            <Select
              value={agentId || ALL}
              onValueChange={(v) => setAgentId(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v ? "Tümü" : agents.find((a) => a.id === v)?.name ?? v
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {agents.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Tahsilat Yüzdesi</span>
            <Select
              value={percentRange || ALL}
              onValueChange={(v) => setPercentRange(v && v !== ALL ? v : "")}
            >
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    v === ALL || !v
                      ? "Tümü"
                      : PERCENT_RANGE_OPTIONS.find((o) => o.value === v)?.label ?? "Tümü"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Tümü</SelectItem>
                {PERCENT_RANGE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Min Sözleşme Tutarı (€)</span>
            <Input
              type="number"
              inputMode="numeric"
              value={minTutar}
              onChange={(e) => setMinTutar(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && applyFilters(1)}
              placeholder="0"
              className="w-full"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Max Sözleşme Tutarı (€)</span>
            <Input
              type="number"
              inputMode="numeric"
              value={maxTutar}
              onChange={(e) => setMaxTutar(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && applyFilters(1)}
              placeholder="—"
              className="w-full"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Zaman Aralığı</span>
            <Select value={timeRange} onValueChange={(v) => applyTimeRange(v ?? "all")}>
              <SelectTrigger className="w-full">
                <SelectValue>
                  {(v: string) =>
                    TIME_RANGE_OPTIONS.find((o) => o.value === v)?.label ?? "Tümü"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {TIME_RANGE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Sözleşme Tarihi (Baş.)</span>
            <DatePicker value={from} onChange={setFrom} placeholder="Başlangıç" />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Sözleşme Tarihi (Bitiş)</span>
            <DatePicker value={to} onChange={setTo} placeholder="Bitiş" />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox
                checked={showCancelled}
                onCheckedChange={(v) => setShowCancelled(v === true)}
              />
              İptal Edilenleri Göster
            </label>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={clearFilters}>
              Temizle
            </Button>
            <Button onClick={() => applyFilters(1)}>Filtrele</Button>
          </div>
        </div>
      </FadeIn>

      <FadeIn delay={0.14} className="relative z-10 card-surface">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Sözleşme</TableHead>
              <TableHead>Müşteri</TableHead>
              <TableHead>Proje</TableHead>
              <TableHead>Daire No</TableHead>
              <TableHead>Tip</TableHead>
              <TableHead>Kat</TableHead>
              <TableHead>m²</TableHead>
              <TableHead>Acente</TableHead>
              <TableHead>Satış Fiyatı</TableHead>
              <TableHead>Tahsilat %</TableHead>
              <TableHead>Kalan Bakiye</TableHead>
              <TableHead>Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colSpan}>
                  <EmptyState
                    icon={ReceiptText}
                    title="Kayıt bulunamadı"
                    description="Seçili filtrelere uyan bir satış bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            ) : (
              rows
            )}
          </TableBody>
        </Table>
      </FadeIn>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Sayfa {page} / {totalPages} — Toplam {total} sözleşme
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => applyFilters(page - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
              Önceki
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => applyFilters(page + 1)}
            >
              Sonraki
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
