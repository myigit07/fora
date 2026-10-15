"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Landmark, Search, Wallet, Clock3 } from "lucide-react";
import { Input } from "@/components/ui/input";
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
import { EurWithContract, Money } from "@/components/ui/money";
import { EUR, formatMoneyPairText } from "@/lib/money";
import { formatEUR } from "@/lib/format";
import { downloadWorkbook, type ExportSheet } from "@/lib/excel/export-workbook";
import type {
  ReportPdfModel,
  ReportPdfSection,
} from "@/lib/pdf/report-pdf-model";
import { ExportButtons } from "./export-buttons";
import { useReportPdfExport } from "./use-report-pdf-export";
import {
  computePerAgentSummary,
  computePerProjectCommission,
  type SaleForReports,
} from "./aggregations";

const ALL = "__all__";
const NONE = "__none__";
const SEARCH_DEBOUNCE_MS = 300;

// Komisyon (toplam/ödenen/kalan) yalnızca ACENTE_ILE kanalında gerçektir —
// computePerAgentSummary / getAgentSalesWithCommission ile aynı kapı.
// Komisyon kur farkı rengi: + kazanç (yeşil), − zarar (kırmızı), 0 nötr.
function fxClass(value: number): string {
  const v = Math.round(value);
  return v > 0 ? "text-success-text" : v < 0 ? "text-danger-text" : "";
}

// Ödenen = gerçek EUR (ödeme günü kuru); kalan = sözleşme kuruyla (yükleyici).
// Kuruş düzeyinde: Toplam Komisyon = Ödenen − Kur Farkı + Kalan.
function saleCommission(sale: SaleForReports) {
  const isAgent = sale.salesChannel === "ACENTE_ILE";
  return {
    total: isAgent ? sale.commissionAmountEur : 0,
    paid: isAgent ? sale.commissionPaidEur : 0,
    remaining: isAgent ? sale.commissionRemainingEur : 0,
    // Aynı tutarlar SÖZLEŞME para biriminde (satır parantezleri).
    totalContract: isAgent ? sale.commissionAmount : 0,
    paidContract: isAgent ? sale.commissionPaid : 0,
    remainingContract: isAgent ? sale.commissionRemaining : 0,
  };
}

// PDF satır hücresi: EUR + EUR dışı sözleşmede alt satırda sözleşme tutarı.
function pairText(eur: number, value: number, currency: string) {
  return formatMoneyPairText(eur, EUR, value, currency);
}

export function AgentsReportTab({ sales }: { sales: SaleForReports[] }) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [projectId, setProjectId] = useState(ALL);
  const [agentId, setAgentId] = useState(ALL);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(search);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [search]);

  const projectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sales) map.set(s.projectId, s.projectName);
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "tr")
    );
  }, [sales]);

  const agentOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sales) {
      if (s.agentId && s.agentName) map.set(s.agentId, s.agentName);
    }
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) =>
      a.name.localeCompare(b.name, "tr")
    );
  }, [sales]);

  const projectFilteredSales = useMemo(
    () => (projectId === ALL ? sales : sales.filter((s) => s.projectId === projectId)),
    [sales, projectId]
  );
  const perAgentSummary = useMemo(
    () => computePerAgentSummary(projectFilteredSales),
    [projectFilteredSales]
  );

  const filteredSummary = useMemo(() => {
    const term = debouncedSearch.trim().toLocaleLowerCase("tr");
    return perAgentSummary.filter((a) => {
      if (agentId !== ALL && a.agentId !== agentId) return false;
      if (term && !a.agentName.toLocaleLowerCase("tr").includes(term)) return false;
      return true;
    });
  }, [perAgentSummary, debouncedSearch, agentId]);

  const totals = useMemo(
    () =>
      filteredSummary.reduce(
        (acc, a) => ({
          totalPayable: acc.totalPayable + a.totalCommission,
          totalPaid: acc.totalPaid + a.paidCommission,
          totalRemaining: acc.totalRemaining + a.remainingCommission,
        }),
        { totalPayable: 0, totalPaid: 0, totalRemaining: 0 }
      ),
    [filteredSummary]
  );

  // Part B.1 — Proje Bazlı Komisyon Özeti (ACENTE_ILE gated, tüm satışlar).
  const perProjectCommission = useMemo(
    () => computePerProjectCommission(sales),
    [sales]
  );
  const projectCommissionTotals = useMemo(
    () =>
      perProjectCommission.reduce(
        (acc, p) => ({
          total: acc.total + p.totalCommission,
          paid: acc.paid + p.paidCommission,
          fx: acc.fx + p.commissionFxDiff,
          remaining: acc.remaining + p.remainingCommission,
        }),
        { total: 0, paid: 0, fx: 0, remaining: 0 }
      ),
    [perProjectCommission]
  );

  // Part B.2 — Komisyon Detay Bilgisi (kademeli Proje → Daire seçimi).
  const [detailProjectId, setDetailProjectId] = useState(NONE);
  const [detailSaleId, setDetailSaleId] = useState(NONE);

  const detailApartmentOptions = useMemo(
    () =>
      detailProjectId === NONE
        ? []
        : sales
            .filter((s) => s.projectId === detailProjectId)
            .map((s) => ({ saleId: s.id, unitNo: s.unitNo }))
            .sort((a, b) => a.unitNo.localeCompare(b.unitNo, "tr")),
    [sales, detailProjectId]
  );

  const selectedDetailSale =
    detailSaleId === NONE ? undefined : sales.find((s) => s.id === detailSaleId);
  // ORTAK: taksit/tahsilat sözleşme seviyesinde ortak olduğundan tek daireyi
  // izole göstermek yanıltıcı olur — aynı sözleşmedeki tüm daireleri getir.
  const detailIsOrtak =
    !!selectedDetailSale &&
    selectedDetailSale.paymentEntryMode === "ORTAK" &&
    !!selectedDetailSale.contractId;
  const detailSales = useMemo(() => {
    if (!selectedDetailSale) return [];
    if (detailIsOrtak) {
      return sales
        .filter((s) => s.contractId === selectedDetailSale.contractId)
        .sort((a, b) => a.unitNo.localeCompare(b.unitNo, "tr"));
    }
    return [selectedDetailSale];
  }, [sales, selectedDetailSale, detailIsOrtak]);

  const detailTotals = useMemo(
    () =>
      detailSales.reduce(
        (acc, s) => {
          const c = saleCommission(s);
          return {
            total: acc.total + c.total,
            paid: acc.paid + c.paid,
            remaining: acc.remaining + c.remaining,
            collected: acc.collected + s.collectedEur,
            balance: acc.balance + s.remainingEur,
          };
        },
        { total: 0, paid: 0, remaining: 0, collected: 0, balance: 0 }
      ),
    [detailSales]
  );

  const { exportPdf, isExporting } = useReportPdfExport();

  async function buildPdfModel(): Promise<ReportPdfModel> {
    const projectLabel =
      projectId === ALL ? "Tümü" : projectOptions.find((p) => p.id === projectId)?.name ?? projectId;
    const agentLabel =
      agentId === ALL ? "Tümü" : agentOptions.find((a) => a.id === agentId)?.name ?? agentId;
    const summaryDescParts = [`Proje: ${projectLabel}`, `Acente: ${agentLabel}`];
    if (debouncedSearch.trim()) summaryDescParts.push(`Ara: "${debouncedSearch.trim()}"`);

    const sections: ReportPdfSection[] = [
      {
        heading: "Komisyon Özeti",
        kpis: [
          { label: "Toplam Ödenecek Komisyon", value: formatEUR(totals.totalPayable) },
          { label: "Ödenen Komisyon", value: formatEUR(totals.totalPaid) },
          { label: "Kalan Komisyon", value: formatEUR(totals.totalRemaining) },
        ],
      },
      {
        heading: "Acente Bazlı Komisyon Özeti",
        description: summaryDescParts.join(" · "),
        table: {
          columns: [
            { header: "Acente", width: 1.3 },
            { header: "Firma", width: 1.2 },
            { header: "Satış Adedi", align: "right" },
            { header: "Toplam Satış", align: "right" },
            { header: "Toplam Komisyon", align: "right" },
            { header: "Ödenen", align: "right" },
            { header: "Kur Farkı", align: "right" },
            { header: "Kalan", align: "right" },
          ],
          rows: filteredSummary.map((a) => [
            a.agentName,
            a.firmName || "—",
            a.salesCount,
            formatEUR(a.totalSalesEur),
            formatEUR(a.totalCommission),
            formatEUR(a.paidCommission),
            formatEUR(a.commissionFxDiff),
            formatEUR(a.remainingCommission),
          ]),
        },
      },
      {
        heading: "Proje Bazlı Komisyon Özeti",
        table: {
          columns: [
            { header: "Proje" },
            { header: "Satış Adedi", align: "right" },
            { header: "Toplam Komisyon", align: "right" },
            { header: "Ödenen", align: "right" },
            { header: "Kur Farkı", align: "right" },
            { header: "Kalan", align: "right" },
          ],
          rows: perProjectCommission.map((p) => [
            p.projectName,
            p.salesCount,
            formatEUR(p.totalCommission),
            formatEUR(p.paidCommission),
            formatEUR(p.commissionFxDiff),
            formatEUR(p.remainingCommission),
          ]),
          totalRow:
            perProjectCommission.length > 0
              ? [
                  "Toplam",
                  "",
                  formatEUR(projectCommissionTotals.total),
                  formatEUR(projectCommissionTotals.paid),
                  formatEUR(projectCommissionTotals.fx),
                  formatEUR(projectCommissionTotals.remaining),
                ]
              : undefined,
        },
      },
    ];

    // Komisyon Detay: yalnızca bir daire seçiliyse (ekrandaki drill-down neyse o).
    // ORTAK sözleşmede sözleşmedeki tüm daireler + "Sözleşme Toplamı" satırı.
    if (selectedDetailSale) {
      const detailProjectLabel =
        projectOptions.find((p) => p.id === detailProjectId)?.name ?? detailProjectId;
      const detailDesc = `Proje: ${detailProjectLabel} · Daire: ${selectedDetailSale.unitNo}${
        detailIsOrtak
          ? ` · ORTAK Sözleşme${selectedDetailSale.contractNumber ? ` (${selectedDetailSale.contractNumber})` : ""}`
          : ""
      }`;
      sections.push({
        heading: "Komisyon Detay Bilgisi",
        description: detailDesc,
        note: detailIsOrtak
          ? "ORTAK sözleşme: taksit/tahsilat ortak paylaşıldığından sözleşmedeki tüm daireler birlikte gösteriliyor."
          : undefined,
        table: {
          columns: [
            { header: "Daire" },
            { header: "Alıcı(lar)", width: 1.4 },
            { header: "Acente", width: 1.1 },
            { header: "Güncel Satış Temsilcisi", width: 1.1 },
            { header: "Toplam Komisyon", align: "right" },
            { header: "Ödenen", align: "right" },
            { header: "Kalan Komisyon", align: "right" },
            { header: "Tahsil Edilen", align: "right" },
            { header: "Kalan Bakiye", align: "right" },
          ],
          rows: detailSales.map((s) => {
            const c = saleCommission(s);
            const isAcente = s.salesChannel === "ACENTE_ILE";
            return [
              s.unitNo,
              s.customerName,
              isAcente ? s.agentName ?? "—" : "—",
              s.currentSalesRepNames ?? "—",
              isAcente ? pairText(c.total, c.totalContract, s.currency) : "—",
              isAcente ? pairText(c.paid, c.paidContract, s.currency) : "—",
              isAcente ? pairText(c.remaining, c.remainingContract, s.currency) : "—",
              pairText(s.collectedEur, s.collectedContract, s.currency),
              pairText(s.remainingEur, s.remaining, s.currency),
            ];
          }),
          totalRow:
            detailIsOrtak && detailSales.length > 1
              ? [
                  "Sözleşme Toplamı",
                  "",
                  "",
                  "",
                  formatEUR(detailTotals.total),
                  formatEUR(detailTotals.paid),
                  formatEUR(detailTotals.remaining),
                  formatEUR(detailTotals.collected),
                  formatEUR(detailTotals.balance),
                ]
              : undefined,
        },
      });
    }

    return { title: "Acente & Komisyon Raporları", sections };
  }

  function handlePdfExport() {
    exportPdf(buildPdfModel, "acente-komisyon-raporlari.pdf");
  }

  function handleExport() {
    const sheets: ExportSheet[] = [
      {
        name: "Komisyon Özeti (KPI)",
        rows: [
          { Kalem: "Toplam Ödenecek Komisyon", Tutar: totals.totalPayable },
          { Kalem: "Ödenen Komisyon", Tutar: totals.totalPaid },
          { Kalem: "Kalan Komisyon", Tutar: totals.totalRemaining },
        ],
        currencyColumns: ["Tutar"],
      },
      {
        name: "Acente Özeti",
        rows: filteredSummary.map((a) => ({
          Acente: a.agentName,
          Firma: a.firmName || "",
          "Satış Adedi": a.salesCount,
          "Toplam Satış": a.totalSalesEur,
          "Toplam Komisyon": a.totalCommission,
          Ödenen: a.paidCommission,
          "Kur Farkı": a.commissionFxDiff,
          Kalan: a.remainingCommission,
        })),
        currencyColumns: ["Toplam Satış", "Toplam Komisyon", "Ödenen", "Kur Farkı", "Kalan"],
      },
      {
        name: "Proje Bazlı Komisyon",
        rows: perProjectCommission.map((p) => ({
          Proje: p.projectName,
          "Satış Adedi": p.salesCount,
          "Toplam Komisyon": p.totalCommission,
          Ödenen: p.paidCommission,
          "Kur Farkı": p.commissionFxDiff,
          Kalan: p.remainingCommission,
        })),
        currencyColumns: ["Toplam Komisyon", "Ödenen", "Kur Farkı", "Kalan"],
      },
    ];

    // Komisyon Detay: yalnızca bir daire seçiliyse. Seçili görünüm neyse (tek
    // daire veya ORTAK sözleşmenin tüm daireleri) onu aynen dışa aktarır.
    if (selectedDetailSale) {
      sheets.push({
        name: "Komisyon Detay",
        rows: detailSales.map((s) => {
          const c = saleCommission(s);
          const isAcente = s.salesChannel === "ACENTE_ILE";
          return {
            Daire: s.unitNo,
            "Alıcı(lar)": s.customerName,
            Acente: isAcente ? s.agentName ?? "" : "",
            "Güncel Satış Temsilcisi": s.currentSalesRepNames ?? "",
            "Toplam Komisyon": c.total,
            Ödenen: c.paid,
            "Kalan Komisyon": c.remaining,
            "Tahsil Edilen": s.collectedEur,
            "Kalan Bakiye": s.remainingEur,
            // Çoklu para birimi: aynı tutarlar sözleşme biriminde (EUR'da aynı).
            "Para Birimi": s.currency,
            "Toplam Komisyon (Sözleşme Para Birimi)": c.totalContract,
            "Ödenen (Sözleşme Para Birimi)": c.paidContract,
            "Kalan Komisyon (Sözleşme Para Birimi)": c.remainingContract,
            "Tahsil Edilen (Sözleşme Para Birimi)": s.collectedContract,
            "Kalan Bakiye (Sözleşme Para Birimi)": s.remaining,
          };
        }),
        currencyColumns: [
          "Toplam Komisyon",
          "Ödenen",
          "Kalan Komisyon",
          "Tahsil Edilen",
          "Kalan Bakiye",
        ],
        numberColumns: [
          "Toplam Komisyon (Sözleşme Para Birimi)",
          "Ödenen (Sözleşme Para Birimi)",
          "Kalan Komisyon (Sözleşme Para Birimi)",
          "Tahsil Edilen (Sözleşme Para Birimi)",
          "Kalan Bakiye (Sözleşme Para Birimi)",
        ],
      });
    }

    downloadWorkbook(sheets, "acente-komisyon-raporlari.xlsx");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Acente bazlı satış hacmi ve komisyon tahsilat durumu.
        </p>
        <ExportButtons
          onExcel={handleExport}
          onPdf={handlePdfExport}
          isPdfLoading={isExporting}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card-surface flex items-center gap-3 p-[0.8571rem]">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
            <Landmark className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Toplam Ödenecek Komisyon</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              <Money value={totals.totalPayable} />
            </p>
          </div>
        </div>
        <div className="card-surface flex items-center gap-3 p-[0.8571rem]">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
            <Wallet className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Ödenen Komisyon</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              <Money value={totals.totalPaid} />
            </p>
          </div>
        </div>
        <div className="card-surface flex items-center gap-3 p-[0.8571rem]">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
            <Clock3 className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Kalan Komisyon</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
              <Money value={totals.totalRemaining} />
            </p>
          </div>
        </div>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Acente Bazlı Komisyon Özeti
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Proje</span>
              <Select value={projectId} onValueChange={(v) => setProjectId(v ?? ALL)}>
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {(v: string) =>
                      v === ALL ? "Tümü" : projectOptions.find((p) => p.id === v)?.name ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Tümü</SelectItem>
                  {projectOptions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Acente</span>
              <Select value={agentId} onValueChange={(v) => setAgentId(v ?? ALL)}>
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {(v: string) =>
                      v === ALL ? "Tümü" : agentOptions.find((a) => a.id === v)?.name ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Tümü</SelectItem>
                  {agentOptions.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Ara</span>
              <div className="relative w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Acente adına göre ara..."
                  className="pl-8"
                />
              </div>
            </div>
          </div>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Acente</TableHead>
              <TableHead>Firma</TableHead>
              <TableHead>Satış Adedi</TableHead>
              <TableHead>Toplam Satış</TableHead>
              <TableHead>Toplam Komisyon</TableHead>
              <TableHead>Ödenen</TableHead>
              <TableHead>Kur Farkı</TableHead>
              <TableHead>Kalan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredSummary.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center text-muted-foreground">
                  {perAgentSummary.length === 0
                    ? "Veri yok."
                    : "Aramayla eşleşen acente bulunamadı."}
                </TableCell>
              </TableRow>
            )}
            {filteredSummary.map((a) => (
              <TableRow key={a.agentId}>
                <TableCell>
                  <Link
                    href={`/raporlar/emlakcilar/${a.agentId}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {a.agentName}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {a.firmName || "—"}
                </TableCell>
                <TableCell>{a.salesCount}</TableCell>
                <TableCell><Money value={a.totalSalesEur} /></TableCell>
                <TableCell><Money value={a.totalCommission} /></TableCell>
                <TableCell><Money value={a.paidCommission} /></TableCell>
                <TableCell className={fxClass(a.commissionFxDiff)}><Money value={a.commissionFxDiff} /></TableCell>
                <TableCell><Money value={a.remainingCommission} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Proje Bazlı Komisyon Özeti
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proje</TableHead>
              <TableHead>Satış Adedi</TableHead>
              <TableHead>Toplam Komisyon</TableHead>
              <TableHead>Ödenen</TableHead>
              <TableHead>Kur Farkı</TableHead>
              <TableHead>Kalan</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {perProjectCommission.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  Veri yok.
                </TableCell>
              </TableRow>
            )}
            {perProjectCommission.map((p) => (
              <TableRow key={p.projectId}>
                <TableCell className="font-medium">{p.projectName}</TableCell>
                <TableCell>{p.salesCount}</TableCell>
                <TableCell><Money value={p.totalCommission} /></TableCell>
                <TableCell><Money value={p.paidCommission} /></TableCell>
                <TableCell className={fxClass(p.commissionFxDiff)}><Money value={p.commissionFxDiff} /></TableCell>
                <TableCell><Money value={p.remainingCommission} /></TableCell>
              </TableRow>
            ))}
            {perProjectCommission.length > 0 && (
              <TableRow className="border-t-2 font-semibold">
                <TableCell>Toplam</TableCell>
                <TableCell />
                <TableCell><Money value={projectCommissionTotals.total} /></TableCell>
                <TableCell><Money value={projectCommissionTotals.paid} /></TableCell>
                <TableCell className={fxClass(projectCommissionTotals.fx)}><Money value={projectCommissionTotals.fx} /></TableCell>
                <TableCell><Money value={projectCommissionTotals.remaining} /></TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="card-surface p-[0.8571rem]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Komisyon Detay Bilgisi
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Proje</span>
              <Select
                value={detailProjectId}
                onValueChange={(v) => {
                  setDetailProjectId(v ?? NONE);
                  setDetailSaleId(NONE);
                }}
              >
                <SelectTrigger className="w-44">
                  <SelectValue>
                    {(v: string) =>
                      v === NONE
                        ? "Proje seçin"
                        : projectOptions.find((p) => p.id === v)?.name ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {projectOptions.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">Daire</span>
              <Select
                value={detailSaleId}
                onValueChange={(v) => setDetailSaleId(v ?? NONE)}
                disabled={detailProjectId === NONE}
              >
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {(v: string) =>
                      v === NONE
                        ? "Daire seçin"
                        : detailApartmentOptions.find((a) => a.saleId === v)?.unitNo ?? v
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {detailApartmentOptions.map((a) => (
                    <SelectItem key={a.saleId} value={a.saleId}>
                      {a.unitNo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        {!selectedDetailSale ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Komisyon detayını görmek için bir proje ve daire seçin.
          </p>
        ) : (
          <>
            {detailIsOrtak && (
              <div className="mb-3 rounded-lg border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  ORTAK Sözleşme{selectedDetailSale.contractNumber ? ` (${selectedDetailSale.contractNumber})` : ""}.
                </span>{" "}
                Bu daire aynı sözleşmedeki diğer daire(ler)le taksit ve tahsilatı
                ortak paylaşır; aşağıda sözleşmedeki tüm daireler gösterilmektedir.
              </div>
            )}
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Daire</TableHead>
                  <TableHead>Alıcı(lar)</TableHead>
                  <TableHead>Acente</TableHead>
                  <TableHead>Güncel Satış Temsilcisi</TableHead>
                  <TableHead>Toplam Komisyon</TableHead>
                  <TableHead>Ödenen</TableHead>
                  <TableHead>Kalan Komisyon</TableHead>
                  <TableHead>Tahsil Edilen</TableHead>
                  <TableHead>Kalan Bakiye</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detailSales.map((s) => {
                  const c = saleCommission(s);
                  const isAcente = s.salesChannel === "ACENTE_ILE";
                  return (
                    <TableRow key={s.id}>
                      <TableCell className="font-medium">{s.unitNo}</TableCell>
                      <TableCell>{s.customerName}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {isAcente ? s.agentName ?? "—" : "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {s.currentSalesRepNames ?? "—"}
                      </TableCell>
                      {/* 9 sütunlu dar tablo: sözleşme tutarı parantezi alt satırda. */}
                      <TableCell>
                        {isAcente ? (
                          <EurWithContract eur={c.total} value={c.totalContract} currency={s.currency} stacked />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {isAcente ? (
                          <EurWithContract eur={c.paid} value={c.paidContract} currency={s.currency} stacked />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        {isAcente ? (
                          <EurWithContract
                            eur={c.remaining}
                            value={c.remainingContract}
                            currency={s.currency}
                            stacked
                          />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <EurWithContract eur={s.collectedEur} value={s.collectedContract} currency={s.currency} stacked />
                      </TableCell>
                      <TableCell>
                        <EurWithContract eur={s.remainingEur} value={s.remaining} currency={s.currency} stacked />
                      </TableCell>
                    </TableRow>
                  );
                })}
                {detailIsOrtak && detailSales.length > 1 && (
                  <TableRow className="border-t-2 font-semibold">
                    <TableCell colSpan={4}>Sözleşme Toplamı</TableCell>
                    <TableCell><Money value={detailTotals.total} /></TableCell>
                    <TableCell><Money value={detailTotals.paid} /></TableCell>
                    <TableCell><Money value={detailTotals.remaining} /></TableCell>
                    <TableCell><Money value={detailTotals.collected} /></TableCell>
                    <TableCell><Money value={detailTotals.balance} /></TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </>
        )}
      </div>
    </div>
  );
}
