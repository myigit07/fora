---
paths:
  - "src/lib/storage/**"
  - "next.config.mjs"
---

# File storage (Cloudflare R2)

Update IN PLACE; no history.

## Client
- `@aws-sdk/client-s3` `S3Client` singleton (`r2-client.ts`, `region: "auto"`, endpoint `R2_ENDPOINT`
  or derived from `R2_ACCOUNT_ID`).
- Getters THROW if any `R2_*` env var is missing.

## API (`index.ts`)
- `uploadFile({bytes, declaredType?, keyPrefix?, constraints?})` → validates, `PutObject`, returns
  the object KEY. Persist keys, never URLs. `constraints` `{maxBytes?, allowedTypes?}` tighten limits
  per field. An R2 failure returns "Dosya yüklenemedi (kod: XXXXXX). Sorun devam ederse bu kodu
  iletin." (`actionErrorMessage` with a lead text; the log has the same code + errorSummary).
- `getPresignedDownloadUrl(key, expiresInSeconds = 3600)`: the bucket stays PRIVATE.
  Presign only on guarded pages, and only NON-sensitive files (floor plan, contract templates,
  customer photo shown inline as an avatar — auditing every render would be noise).
- **Sensitive files** open only via `GET /api/dosyalar/[tur]/[id]` (`sensitiveFileLink`,
  `src/lib/file-links.ts`): permission key + tenant check → ONE `DOWNLOAD` audit row → 302 to a
  60 s presigned URL (`Cache-Control: no-store`). Kinds: `pasaport` (`customer.passport.download`;
  identity document), `uretilen-sozlesme` + `imzali-sozlesme` (`contract.download`; buyer identity,
  signatures, prices), `imza-sirkuleri` (`definitions.view`; signatories' signatures + ID numbers).
  Another company's id → 404, nothing audited. `test:guard-coverage` fails if a page presigns any
  of these keys.
- `getFileBytes(key)`: server-side reads (templates, floor plans).
- `deleteFile(key)` (throws). `deleteFileBestEffort(key, context)`: never throws, logs only context +
  `errorSummary`; use it AFTER a DB delete so an R2 failure never fails the delete.

## Deletion
- Deleting a row that owns an R2 key also deletes the object (DB first, then best-effort R2):
  `deleteApartment` → `planKey`, `deleteAgent` → `signatureCircularKey`. Replacing/removing a file
  deletes the previous object the same way.
- `GeneratedContract`, `SignedContractUpload` and `ContractTemplate` objects are kept by design
  (history). There is no buyer/company/contract delete path today.

## Validation (`validation.ts`)
- Validation is by content signature (magic bytes), not the declared MIME type. A contradicting
  declared type is rejected.
- **Defaults:** 10 MB (`MAX_FILE_SIZE_BYTES`), `DEFAULT_ALLOWED_TYPES` = pdf/png/jpeg.
- **Opt-in sets:**
  - `IMAGE_ONLY_TYPES` + `MAX_PHOTO_SIZE_BYTES` (3 MB): customer photo.
  - `PDF_ONLY_TYPES`: İmzalı Sözleşme.
  - `DOCX_ONLY_TYPES` + `MAX_DOCX_SIZE_BYTES`: contract templates. `.docx` is a ZIP (magic bytes `PK\x03\x04`), so callers also
    check that `word/document.xml` exists (pizzip). It is NOT in the defaults.

## Wired fields
- `Customer.photoKey` / `passportPdfKey`: new uploads under `companies/<companyId>/customers/<id>/<field>/`;
  older objects keep their `customers/<id>/…` key (reads always use the stored key — never rewrite).
- `Apartment.planKey` (required on single-add create).
- `Agent.signatureCircularKey`.
- `ContractTemplate.fileKey`.
- `GeneratedContract.fileKey`.
- `SignedContractUpload.fileKey`: PDF only, append-only. Uploaded by `uploadSignedContract`
  (`sozlesmeler/[id]/actions.ts`, all roles for now, rejected when cancelled, audit
  `SIGNED_CONTRACT_UPLOADED`).
- Not in R2: the company logo stays a base64 data URI on `Company.logoUrl` (Railway FS is ephemeral).

## Body limit
- Server Actions `bodySizeLimit` is **12 MB** in `next.config.mjs`. It must exceed the largest upload
  (10 MB) + multipart overhead: Next rejects an oversize POST with an uncaught 500 BEFORE the action's
  own size check.
- Client dialogs also pre-check size for a friendly toast.
