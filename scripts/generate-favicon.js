// Regenerates public/favicon.ico from public/fora-logo.png.
// Run with: node scripts/generate-favicon.js
const path = require("path");
const fs = require("fs");
const sharp = require("sharp");

const SOURCE = path.join(__dirname, "..", "public", "fora-logo.png");
const OUTPUT = path.join(__dirname, "..", "public", "favicon.ico");
const SIZES = [16, 32, 48];

function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  let offset = headerSize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(count, 4);

  pngBuffers.forEach(({ size, data }, i) => {
    const entryOffset = 6 + i * 16;
    header.writeUInt8(size === 256 ? 0 : size, entryOffset); // width
    header.writeUInt8(size === 256 ? 0 : size, entryOffset + 1); // height
    header.writeUInt8(0, entryOffset + 2); // color count
    header.writeUInt8(0, entryOffset + 3); // reserved
    header.writeUInt16LE(1, entryOffset + 4); // planes
    header.writeUInt16LE(32, entryOffset + 6); // bit count
    header.writeUInt32LE(data.length, entryOffset + 8); // bytes in resource
    header.writeUInt32LE(offset, entryOffset + 12); // image offset
    offset += data.length;
  });

  return Buffer.concat([header, ...pngBuffers.map((p) => p.data)]);
}

async function main() {
  const pngBuffers = await Promise.all(
    SIZES.map(async (size) => ({
      size,
      data: await sharp(SOURCE)
        .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer(),
    }))
  );

  const ico = buildIco(pngBuffers);
  fs.writeFileSync(OUTPUT, ico);
  console.log(`Wrote ${OUTPUT} (${ico.length} bytes, sizes: ${SIZES.join(", ")})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
