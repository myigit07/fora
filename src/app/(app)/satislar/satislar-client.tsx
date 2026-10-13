"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { Money, MoneyWithEur } from "@/components/ui/money";
import { toEur } from "@/lib/money";
import { cn } from "@/lib/utils";
import { PERCENT_RANGE_OPTIONS } from "@/lib/sale-filter-options";
import { toRangeStartParam, toRangeEndParam } from "@/lib/date-range";
import {
  endListRestore,
  readListFilters,
  writeListFilters,
} from "@/lib/list-filter-storage";
import { querySatislarList, type SatislarListFilters } from "./list-actions";
import type { SatislarPageData } from "./list-data";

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
  // Satış fiyatı SÖZLEŞME biriminde (alan adındaki "Eur" eski).
  salePriceEur: string;
  currency: string;
  eurRate: number;
  // Satış fiyatının EUR karşılığı (sözleşme kuruyla daire payı, kuruş-tam).
  salePriceInEur: number;
  // Tahsil edilen — sözleşme para biriminde (borçtan düşen; ORTAK'ta dairenin payı).
  collected: number;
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
  return price > 0 ? Math.round((line.collected / price) * 100) : 0;
}

// The 11 per-row cells (Müşteri → Durum). Rendered for every row; the leading
// merged "Sözleşme" cell is rendered separately (rowSpan) on a group's first row.
function LineCells({ line }: { line: SaleLine }) {
  const salePrice = Number(line.salePriceEur);
  const collectedPercent = collectedPercentOf(line);
  const remaining = salePrice - line.collected;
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
      {/* Sözleşme biriminde + EUR dışıysa soluk EUR parantezi — liste çok sütunlu,
          parantez alt satırda (sütun genişlemez; satır zaten çok satırlı). */}
      <TableCell>
        <MoneyWithEur value={salePrice} currency={line.currency} eur={line.salePriceInEur} stacked />
      </TableCell>
      <TableCell>%{collectedPercent}</TableCell>
      <TableCell>
        <MoneyWithEur value={remaining} currency={line.currency} eur={toEur(remaining, line.eurRate)} stacked />
      </TableCell>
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
  currency,
  rowSpan,
  thick,
  cancelled,
}: {
  no: string | null;
  rep: string | null;
  date: string;
  total: number;
  currency: string;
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
          {/* Toplam: yalnız sözleşme birimi — parantez YOK. */}
          <Money value={total} currency={currency} className="font-bold" />
        </div>
      </div>
    </TableCell>
  );
}

const LIST_KEY = "satislar";

const EMPTY_FILTERS: SatislarListFilters = {
  projectId: "",
  agentId: "",
  type: "",
  from: "",
  to: "",
  customer: "",
  unitNo: "",
  showCancelled: false,
  percentRange: "",
  sozlesmeNo: "",
  salesRep: "",
  minTutar: "",
  maxTutar: "",
};

// sessionStorage'daki kayıt: uygulanmış filtreler + sayfa + "Zaman Aralığı" seçimi.
type StoredListState = { filters: SatislarListFilters; page: number; timeRange: string };

const isEmptyFilters = (f: SatislarListFilters) =>
  Object.values(f).every((v) => v === "" || v === false);

export function SatislarClient({
  initial,
  pageSize,
  projects,
  agents,
  types,
  salesReps,
  canCreate,
  canImport,
}: {
  initial: SatislarPageData;
  pageSize: number;
  projects: Option[];
  agents: Option[];
  types: string[];
  salesReps: Option[];
  /** sale.create — Yeni Satış Ekle. */
  canCreate: boolean;
  /** sale.import — Excel'den İçe Aktar. */
  canImport: boolean;
}) {
  const router = useRouter();
  const [projectId, setProjectId] = useState("");
  const [agentId, setAgentId] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState<Date | undefined>(undefined);
  const [to, setTo] = useState<Date | undefined>(undefined);
  const [customer, setCustomer] = useState("");
  const [unitNo, setUnitNo] = useState("");
  const [timeRange, setTimeRange] = useState("all");
  const [showCancelled, setShowCancelled] = useState(false);
  const [percentRange, setPercentRange] = useState("");
  const [sozlesmeNo, setSozlesmeNo] = useState("");
  const [salesRep, setSalesRep] = useState("");
  const [minTutar, setMinTutar] = useState("");
  const [maxTutar, setMaxTutar] = useState("");

  // Gösterilen liste + ona ait (uygulanmış) filtreler. Excel dışa aktarma da
  // uygulanmış filtreleri kullanır → ekrandaki listeyle aynı kayıtlar.
  const [data, setData] = useState<SatislarPageData>(initial);
  const [applied, setApplied] = useState<SatislarListFilters>(EMPTY_FILTERS);
  // Kayıtlı filtre geri yüklenirken tablo yerine iskelet (filtresiz veri görünmez).
  const [restoring, setRestoring] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestId = useRef(0);
  const { groups, total, page } = data;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function currentFilters(): SatislarListFilters {
    return {
      projectId,
      agentId,
      type,
      from: from ? toRangeStartParam(from) : "",
      to: to ? toRangeEndParam(to) : "",
      customer,
      unitNo,
      showCancelled,
      percentRange,
      sozlesmeNo,
      salesRep,
      minTutar,
      maxTutar,
    };
  }

  // Listeyi sunucu aksiyonuyla iste; yalnız en son isteğin sonucu uygulanır.
  async function runQuery(f: SatislarListFilters, nextPage: number, range = timeRange) {
    const id = ++requestId.current;
    const res = await querySatislarList(f, nextPage);
    if (id !== requestId.current) return;
    if ("error" in res) {
      setLoadError(res.error);
      return;
    }
    setLoadError(null);
    setData(res.data);
    setApplied(f);
    writeListFilters(
      LIST_KEY,
      isEmptyFilters(f) && res.data.page === 1
        ? null
        : ({ filters: f, page: res.data.page, timeRange: range } satisfies StoredListState)
    );
  }

  function applyFilters(nextPage = 1) {
    void runQuery(currentFilters(), nextPage);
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
    // Filtresiz 1. sayfa; kayıt silinir (runQuery boş filtrede kaydı kaldırır).
    void runQuery(EMPTY_FILTERS, 1, "all");
  }

  // Excel dışa aktarma: ekranda uygulanmış filtrelerle aynı sorgu (API isteği,
  // adres çubuğunda görünmez).
  function buildExportQuery() {
    const params = new URLSearchParams();
    if (applied.projectId) params.set("projectId", applied.projectId);
    if (applied.agentId) params.set("agentId", applied.agentId);
    if (applied.type) params.set("type", applied.type);
    if (applied.from) params.set("from", applied.from);
    if (applied.to) params.set("to", applied.to);
    if (applied.customer) params.set("customer", applied.customer);
    if (applied.unitNo) params.set("unitNo", applied.unitNo);
    if (applied.showCancelled) params.set("showCancelled", "1");
    if (applied.percentRange) params.set("percentRange", applied.percentRange);
    if (applied.sozlesmeNo) params.set("sozlesmeNo", applied.sozlesmeNo);
    if (applied.salesRep) params.set("salesRep", applied.salesRep);
    if (applied.minTutar) params.set("minTutar", applied.minTutar);
    if (applied.maxTutar) params.set("maxTutar", applied.maxTutar);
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
  // Geri yüklemede metin kutularının dolması, otomatik (debounce) filtrelemeyi
  // tetikleyip kayıtlı sayfayı 1'e sıfırlamasın.
  const skipNextDebounce = useRef(false);

  // Kayıtlı filtreyi geri yükle (ilk boyamadan önce: filtresiz liste görünmez).
  // Artık var olmayan değerler (silinmiş proje/acente/temsilci/tip) sessizce düşer.
  useLayoutEffect(() => {
    const stored = readListFilters<Partial<StoredListState>>(LIST_KEY);
    if (!stored?.filters) {
      endListRestore();
      return;
    }
    const s: SatislarListFilters = { ...EMPTY_FILTERS, ...stored.filters };
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    const date = (v: unknown) =>
      typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : "";
    const f: SatislarListFilters = {
      projectId: projects.some((p) => p.id === s.projectId) ? s.projectId : "",
      agentId: agents.some((a) => a.id === s.agentId) ? s.agentId : "",
      type: types.includes(s.type) ? s.type : "",
      salesRep: salesReps.some((r) => r.id === s.salesRep) ? s.salesRep : "",
      percentRange: PERCENT_RANGE_OPTIONS.some((o) => o.value === s.percentRange)
        ? s.percentRange
        : "",
      from: date(s.from),
      to: date(s.to),
      customer: text(s.customer),
      unitNo: text(s.unitNo),
      sozlesmeNo: text(s.sozlesmeNo),
      minTutar: text(s.minTutar),
      maxTutar: text(s.maxTutar),
      showCancelled: s.showCancelled === true,
    };
    const range = TIME_RANGE_OPTIONS.some((o) => o.value === stored.timeRange)
      ? (stored.timeRange as string)
      : "all";
    const storedPage = Number(stored.page) || 1;

    skipNextDebounce.current = !!(f.customer || f.unitNo || f.sozlesmeNo);
    // sessionStorage yalnız tarayıcıda okunur; ilk state'e koymak hydration
    // uyuşmazlığı yaratır — bu yüzden geri yükleme efektte (ilk boyamadan önce).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProjectId(f.projectId);
    setAgentId(f.agentId);
    setType(f.type);
    setFrom(toDateInputValue(f.from));
    setTo(toDateInputValue(f.to));
    setCustomer(f.customer);
    setUnitNo(f.unitNo);
    setTimeRange(range);
    setShowCancelled(f.showCancelled);
    setPercentRange(f.percentRange);
    setSozlesmeNo(f.sozlesmeNo);
    setSalesRep(f.salesRep);
    setMinTutar(f.minTutar);
    setMaxTutar(f.maxTutar);

    if (isEmptyFilters(f) && storedPage <= 1) {
      // Kayıttaki her şey düştü → sunucunun filtresiz listesi zaten doğru.
      skipNextDebounce.current = false;
      writeListFilters(LIST_KEY, null);
      endListRestore();
      return;
    }
    setRestoring(true);
    void runQuery(f, storedPage, range).finally(() => {
      setRestoring(false);
      endListRestore();
    });
    return () => endListRestore();
    // Yalnız ilk yüklemede.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (skipNextDebounce.current) {
      skipNextDebounce.current = false;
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
              currency={lines[0].currency}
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
              {canImport && (
                <Link href="/satislar/ice-aktar">
                  <Button variant="outline">
                    <FileSpreadsheet className="h-4 w-4" />
                    Excel&apos;den İçe Aktar
                  </Button>
                </Link>
              )}
              {canCreate && (
                <Link href="/satislar/yeni">
                  <Button>
                    <Plus className="h-4 w-4" />
                    Yeni Satış Ekle
                  </Button>
                </Link>
              )}
            </>
          }
        />
      </FadeIn>

      <FadeIn delay={0.08} className="relative z-10 card-surface p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
            <span className="text-xs text-muted-foreground">Min Sözleşme Tutarı (EUR karşılığı)</span>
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
          <div className="flex min-w-0 flex-col justify-end gap-1.5">
            <span className="text-xs text-muted-foreground">Max Sözleşme Tutarı (EUR karşılığı)</span>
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

          <div className="flex min-w-0 flex-col justify-end gap-1.5">
            <span className="text-xs text-muted-foreground">Sözleşme Tarihi (Baş.)</span>
            <DatePicker value={from} onChange={setFrom} placeholder="Başlangıç" />
          </div>
          <div className="flex min-w-0 flex-col justify-end gap-1.5">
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

      {/* Geri yükleme iskeleti — globals.css [data-list-restore] ile ilk HTML'de de görünür. */}
      <div
        data-list-skeleton
        aria-busy="true"
        aria-label="Liste yükleniyor"
        className={cn("relative z-10 card-surface p-3", restoring ? "block" : "hidden")}
      >
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="h-8 animate-pulse rounded-md bg-muted" />
          ))}
        </div>
      </div>

      {loadError && (
        <p className="relative z-10 text-sm text-danger-text" role="alert">
          {loadError}
        </p>
      )}

      <div data-list-results className={cn("space-y-4", restoring && "hidden")}>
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
    </div>
  );
}
