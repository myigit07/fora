import path from "node:path";
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import {
  computeInstallmentAllocations,
  isOverdueStatus,
} from "@/lib/installment-status";
import { saleBuyerDisplayName } from "@/lib/contract/buyer-names";
import { calcCommissionRate } from "@/lib/contract/pricing";
import { buildOrtakLedgers } from "@/lib/contract/ortak-report-ledgers";
import {
  AcenteFisiDocument,
  type AcenteFisiSale,
  type LogoImage,
} from "@/lib/pdf/acente-fisi-document";

async function loadLogo(logoUrl: string | null): Promise<LogoImage> {
  const dataUriMatch = logoUrl?.match(/^data:image\/(png|jpeg);base64,(.+)$/);
  if (dataUriMatch) {
    const format = dataUriMatch[1] === "png" ? "png" : "jpg";
    return { data: Buffer.from(dataUriMatch[2], "base64"), format };
  }
  try {
    const data = await readFile(path.join(process.cwd(), "public", "fora-logo.png"));
    return { data, format: "png" };
  } catch {
    return null;
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ agentId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  // Commission data must never reach SATIS — same posture as everywhere else.
  // GEÇİCİ (2026-09-11): SATIS de indirebilir (komisyon görünürlüğü dahil) — FINANS/
  // YONETICI ile eşit (kullanıcı kararı). KALICI hâlde son `&& user.role !== "SATIS"`
  // kaldırılmalı (SATIS tekrar 403 alır). bkz. CLAUDE.md "Roles".
  if (user.role !== "FINANS" && user.role !== "YONETICI" && user.role !== "SATIS") {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const { agentId } = await params;
  const agent = await prisma.agent.findUnique({
    where: { id: agentId },
    include: { company: true },
  });
  if (!agent || agent.companyId !== user.companyId) {
    return new NextResponse("Not found", { status: 404 });
  }

  // AKTIF, ACENTE_ILE-channel sales through this agent, oldest → newest (per the
  // fiche spec). Channel filter matches the Satış Kartı commission gate + the
  // shared getAgentSalesWithCommission helper, so commission visibility stays
  // consistent everywhere (legacy null/direct-channel rows are excluded).
  const sales = await prisma.sale.findMany({
    where: {
      agentId: agent.id,
      companyId: user.companyId,
      status: "AKTIF",
      salesChannel: "ACENTE_ILE",
    },
    include: {
      project: { select: { name: true } },
      apartment: { select: { unitNo: true, type: true } },
      // v2: buyer name(s) from the contract's uniform buyer list.
      // paymentEntryMode drives the ORTAK ledger distribution below.
      contract: {
        select: {
          paymentEntryMode: true,
          customers: {
            orderBy: { sortOrder: "asc" },
            select: { customer: { select: { name: true } } },
          },
        },
      },
      installments: { orderBy: { installmentNo: "asc" } },
      collections: { select: { contractAmount: true } },
      commissionPayments: { select: { contractAmount: true } },
    },
    orderBy: { contractDate: "asc" },
  });

  // ORTAK sözleşmelerde taksit/tahsilat Contract seviyesinde (saleId NULL) durur,
  // bu yüzden sale.installments / sale.collections BOŞ gelir — düzeltilmeden ORTAK
  // satışlar fişte €0 tahsilat/tam kalan gösterirdi. Rapor/dashboard/WhatsApp ile
  // aynı paylaşımlı mantığı kullanarak sözleşme-seviyesi figürleri dairelere
  // satış-fiyatı oranıyla kuruş-tam dağıtıyoruz (yalnız görüntü; hiçbir şey
  // kalıcı yazılmaz). DAIRE_BAZLI satışlar kendi Sale-bağlı satırlarını kullanır.
  const ortakLedgers = await buildOrtakLedgers(user.companyId, sales);

  const fisiSales: AcenteFisiSale[] = sales.map((s) => {
    const salePriceEur = Number(s.salePrice);
    // ORTAK sözleşme satışı → dağıtılmış sözleşme-seviyesi defter; aksi hâlde
    // (DAIRE_BAZLI / legacy) Sale'e bağlı kendi satırları.
    const ortakLedger =
      s.contract?.paymentEntryMode === "ORTAK" ? ortakLedgers.get(s.id) : undefined;
    const collectedEur = ortakLedger
      ? ortakLedger.totalCollected
      : s.collections.reduce((sum, c) => sum + Number(c.contractAmount), 0);
    const installmentRows = ortakLedger
      ? ortakLedger.installments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          amountEur: i.amountEur,
          installmentNo: 0,
        }))
      : s.installments.map((i) => ({
          id: i.id,
          dueDate: i.dueDate,
          amountEur: Number(i.amount),
          installmentNo: i.installmentNo,
        }));
    const { byId } = computeInstallmentAllocations(installmentRows, collectedEur);
    // Vadesi geçen tutar = gecikmiş taksitlerin KALAN bakiyesi (FIFO dağıtımı).
    const overdueEur = installmentRows.reduce((sum, i) => {
      const a = byId[i.id];
      return a && isOverdueStatus(a.status) ? sum + a.remaining : sum;
    }, 0);
    const commissionAmountEur = Number(s.commissionAmount);
    const commissionPaidEur = s.commissionPayments.reduce(
      (sum, p) => sum + Number(p.contractAmount),
      0
    );
    return {
      projectName: s.project.name,
      unitNo: s.apartment.unitNo,
      contractDate: s.contractDate,
      customerName: saleBuyerDisplayName(s),
      apartmentType: s.apartment.type,
      salePriceEur,
      collectedEur,
      overdueEur,
      remainingCollectionEur: Math.max(0, salePriceEur - collectedEur),
      commissionAmountEur,
      // Oran saklanmaz — girilen komisyon / satış fiyatından türetilir (bilgi amaçlı).
      commissionRate: calcCommissionRate(commissionAmountEur, salePriceEur),
      commissionPaidEur,
      commissionRemainingEur: commissionAmountEur - commissionPaidEur,
    };
  });

  const logo = await loadLogo(agent.company.logoUrl);

  const buffer = await renderToBuffer(
    AcenteFisiDocument({
      data: {
        company: { name: agent.company.name, logo },
        agent: {
          firmName: agent.firmName,
          name: agent.name,
          taxNo: agent.taxNo,
          phone: agent.phone,
          email: agent.email,
          legalAddress: agent.legalAddress,
        },
        // No single "company signing authority" field exists company-wide, so the
        // firma box auto-fills the company's Unvan; the acente box uses the
        // agent's Sahibi (agent.name).
        firmaSignatureName: agent.company.name,
        acenteSignatureName: agent.name,
        sales: fisiSales,
        generatedAt: new Date(),
      },
    })
  );

  const safeName = (agent.firmName || agent.name).replace(/[^\p{L}\p{N}_-]+/gu, "-");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="acente-fisi-${safeName}.pdf"`,
    },
  });
}
