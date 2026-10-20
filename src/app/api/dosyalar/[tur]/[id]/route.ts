import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermissionRoute } from "@/lib/guards";
import type { PermissionKey } from "@/lib/permissions";
import type { AuditEntityType } from "@/generated/prisma/client";
import { getPresignedDownloadUrl } from "@/lib/storage";
import { auditDataAccess } from "@/lib/audit-access";
import { actionErrorMessage } from "@/lib/action-error";
import type { SensitiveFileKind } from "@/lib/file-links";

// Sensitive R2 files are never presigned at page render: the page links here, and
// this route checks the permission key + tenant ownership, writes ONE audit row
// (DOWNLOAD) and redirects to a presigned URL valid for FILE_URL_SECONDS. Only
// actual opens are audited (no row per page render). Non-sensitive files (floor
// plans, contract templates, customer photo shown inline) are still presigned
// on their pages — see .claude/rules/storage.md.

const FILE_URL_SECONDS = 60;

type FileRef = { key: string; entityId: string; entityName: string | null };

type FileKind = {
  permission: PermissionKey;
  entityType: AuditEntityType;
  load: (id: string, companyId: string) => Promise<FileRef | null>;
};

const FILE_KINDS: Record<SensitiveFileKind, FileKind> = {
  // Customer passport scan (identity document).
  pasaport: {
    permission: "customer.passport.download",
    entityType: "CUSTOMER",
    async load(id, companyId) {
      const c = await prisma.customer.findFirst({
        where: { id, companyId },
        select: { id: true, name: true, passportPdfKey: true },
      });
      return c?.passportPdfKey ? { key: c.passportPdfKey, entityId: c.id, entityName: c.name } : null;
    },
  },
  // Filled Word contract (buyer identity, address, prices).
  "uretilen-sozlesme": {
    permission: "contract.download",
    entityType: "GENERATED_CONTRACT",
    async load(id, companyId) {
      const g = await prisma.generatedContract.findFirst({
        where: {
          id,
          OR: [{ sale: { companyId } }, { customer: { companyId } }, { contract: { companyId } }],
        },
        select: { id: true, fileKey: true, fileName: true },
      });
      return g ? { key: g.fileKey, entityId: g.id, entityName: g.fileName } : null;
    },
  },
  // Wet-signed contract scan (signatures, identity, prices).
  "imzali-sozlesme": {
    permission: "contract.download",
    entityType: "CONTRACT",
    async load(id, companyId) {
      const u = await prisma.signedContractUpload.findFirst({
        where: { id, contract: { companyId } },
        select: { fileKey: true, contractId: true, contract: { select: { contractNumber: true } } },
      });
      return u ? { key: u.fileKey, entityId: u.contractId, entityName: u.contract.contractNumber } : null;
    },
  },
  // Agent's imza sirküleri (signatories' signatures and ID numbers).
  "imza-sirkuleri": {
    permission: "definitions.view",
    entityType: "AGENT",
    async load(id, companyId) {
      const a = await prisma.agent.findFirst({
        where: { id, companyId },
        select: { id: true, name: true, firmName: true, signatureCircularKey: true },
      });
      return a?.signatureCircularKey
        ? { key: a.signatureCircularKey, entityId: a.id, entityName: a.firmName || a.name }
        : null;
    },
  },
};

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ tur: string; id: string }> }
) {
  const { tur, id } = await params;
  const kind = Object.hasOwn(FILE_KINDS, tur) ? FILE_KINDS[tur as SensitiveFileKind] : undefined;
  if (!kind) return new NextResponse("Not found", { status: 404, headers: NO_STORE });

  const auth = await checkPermissionRoute(kind.permission);
  if ("response" in auth) return auth.response;
  const { user } = auth;

  // Another company's id (or a file-less row) is indistinguishable from a missing one.
  const file = await kind.load(id, user.companyId);
  if (!file) return new NextResponse("Not found", { status: 404, headers: NO_STORE });

  let url: string;
  try {
    url = await getPresignedDownloadUrl(file.key, FILE_URL_SECONDS);
  } catch (e) {
    return new NextResponse(actionErrorMessage(e, `api/dosyalar:${tur}`, "Dosya açılamadı"), {
      status: 503,
      headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  await auditDataAccess(user, {
    action: "DOWNLOAD",
    entityType: kind.entityType,
    kind: tur,
    format: "file",
    entityId: file.entityId,
    entityName: file.entityName,
  });

  return NextResponse.redirect(url, { status: 302, headers: NO_STORE });
}
