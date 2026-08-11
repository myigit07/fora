/**
 * Phase-1 smoke test for the contract-generation stack (docxtemplater + pizzip).
 *
 * It ONLY proves the library can load a .docx and read its placeholder tags — it
 * does NOT fill/generate a contract (that is Phase 2). Run with:
 *
 *     npm run smoke:docx
 *
 * Steps:
 *   1. Build a minimal, valid .docx in memory with PizZip (a docx is a ZIP of
 *      OOXML parts) containing simple tags and a loop.
 *   2. Load it with Docxtemplater.
 *   3. Enumerate every placeholder tag via a tag-collecting parser (no lodash /
 *      inspect-module dependency) and print them.
 */
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

// --- 1. Build a minimal valid .docx (ZIP of the three required OOXML parts) ---

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

// A couple of simple tags + a loop, mirroring the real template syntax
// ({alici_ad_soyad}, {#taksitler}...{/taksitler}).
const DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>{firma_unvan} - Alici: {alici_ad_soyad}</w:t></w:r></w:p>
    <w:p><w:r><w:t>{#taksitler}Taksit {taksit_no}: {tutar}{/taksitler}</w:t></w:r></w:p>
  </w:body>
</w:document>`;

const zip = new PizZip();
zip.file("[Content_Types].xml", CONTENT_TYPES);
zip.file("_rels/.rels", RELS);
zip.file("word/document.xml", DOCUMENT_XML);

const docxBuffer = zip.generate({ type: "nodebuffer" });
console.log(`✔ Built in-memory .docx (${docxBuffer.length} bytes)`);

// --- 2. Load it back with Docxtemplater (proves pizzip + docxtemplater load) ---

const loaded = new PizZip(docxBuffer);

// --- 3. Enumerate every tag via a tag-collecting parser -----------------------
// Returning a single-element array for every tag makes loop sections iterate
// exactly once, so nested tags inside {#...}{/...} are visited and recorded too.
const tags = new Set<string>();
const doc = new Docxtemplater(loaded, {
  paragraphLoop: true,
  linebreaks: true,
  parser: (tag: string) => {
    tags.add(tag);
    return { get: () => [{}] };
  },
});
doc.render();

const detected = [...tags].sort();
console.log(`✔ Loaded .docx and detected ${detected.length} tags:`);
for (const tag of detected) {
  console.log(`   • ${tag}`);
}

console.log("✔ docxtemplater + pizzip smoke test passed.");
