"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, ChevronLeft, ChevronRight, Download, FileSpreadsheet, ReceiptText, Building2, Search } from "lucide-react";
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
import { PERCENT_RANGE_OPTIONS } from "@/lib/sale-filter-options";
import { toRangeStartParam, toRangeEndParam } from "@/lib/date-range";

type SaleRow = {
  id: string;
  projectName: string;
  customerId: string;
  customerName: string;
  apartmentId: string;
  unitNo: string;
  type: string;
  floor: number;
  contractDate: string;
  salePriceEur: string;
  collectedEur: number;
  salesManagerName: string | null;
  agentName: string | null;
  status: "AKTIF" | "IPTAL";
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

export function SatislarClient({
  sales,
  total,
  page,
  pageSize,
  projects,
  agents,
  types,
  canCreate,
  filters,
}: {
  sales: SaleRow[];
  total: number;
  page: number;
  pageSize: number;
  projects: Option[];
  agents: Option[];
  types: string[];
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
  const [showSalesManager, setShowSalesManager] = useState(false);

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
  }, [customer, unitNo]);

  return (
    <div className="relative space-y-4">
      <Spotlight className="opacity-60" />

      <FadeIn>
        <PageHeader
          icon={Building2}
          title="Satışlar"
          description="Tüm proje satışlarınızı görüntüleyin ve filtreleyin."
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
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-9">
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
            <span className="text-xs text-muted-foreground">Başlangıç Tarihi</span>
            <DatePicker value={from} onChange={setFrom} placeholder="Başlangıç" />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Bitiş Tarihi</span>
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
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox
                checked={showSalesManager}
                onCheckedChange={(v) => setShowSalesManager(v === true)}
              />
              Satış Temsilcisi Sütununu Göster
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
              <TableHead>Proje</TableHead>
              <TableHead>Müşteri</TableHead>
              {showSalesManager && <TableHead>Satış Temsilcisi</TableHead>}
              <TableHead>Daire No</TableHead>
              <TableHead>Tip</TableHead>
              <TableHead>Kat</TableHead>
              <TableHead>Acente</TableHead>
              <TableHead>Sözleşme Tarihi</TableHead>
              <TableHead>Satış Fiyatı</TableHead>
              <TableHead>Tahsilat %</TableHead>
              <TableHead>Kalan Bakiye</TableHead>
              <TableHead>Durum</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.length === 0 && (
              <TableRow>
                <TableCell colSpan={showSalesManager ? 12 : 11}>
                  <EmptyState
                    icon={ReceiptText}
                    title="Kayıt bulunamadı"
                    description="Seçili filtrelere uyan bir satış bulunmuyor."
                  />
                </TableCell>
              </TableRow>
            )}
            {sales.map((sale) => {
              const salePrice = Number(sale.salePriceEur);
              const collectedPercent =
                salePrice > 0 ? Math.round((sale.collectedEur / salePrice) * 100) : 0;
              const remaining = salePrice - sale.collectedEur;
              return (
                <TableRow
                  key={sale.id}
                  className="cursor-pointer hover:bg-muted/50"
                  onMouseEnter={() => router.prefetch(`/satislar/${sale.id}`)}
                  onClick={() => router.push(`/satislar/${sale.id}`)}
                >
                  <TableCell>{sale.projectName}</TableCell>
                  <TableCell className="font-medium">
                    <Link
                      href={`/tanimlar/musteriler/${sale.customerId}`}
                      className="hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {sale.customerName}
                    </Link>
                  </TableCell>
                  {showSalesManager && (
                    <TableCell>{sale.salesManagerName ?? "—"}</TableCell>
                  )}
                  <TableCell>
                    <Link
                      href={`/tanimlar/daireler/${sale.apartmentId}`}
                      className="hover:underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {sale.unitNo}
                    </Link>
                  </TableCell>
                  <TableCell>{sale.type}</TableCell>
                  <TableCell>{sale.floor}</TableCell>
                  <TableCell>{sale.agentName ?? "Direkt Satış"}</TableCell>
                  <TableCell>
                    {new Date(sale.contractDate).toLocaleDateString("tr-TR")}
                  </TableCell>
                  <TableCell><Money value={salePrice} /></TableCell>
                  <TableCell>%{collectedPercent}</TableCell>
                  <TableCell><Money value={remaining} /></TableCell>
                  <TableCell>
                    <Badge variant={sale.status === "AKTIF" ? "success" : "danger"}>
                      {sale.status === "AKTIF" ? "Aktif" : "İptal"}
                    </Badge>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </FadeIn>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Sayfa {page} / {totalPages} — Toplam {total} kayıt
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
