// Guard kapsam kontrolü. Run with `npm run test:guard-coverage` (tsx).
//
// Sunucu otoritedir: her giriş noktası yetki haritasından (src/lib/permissions.ts)
// bir anahtarla korunmalı. Bu script src/ altını tarar ve şunları ister:
//   • "use server" dosyalarındaki HER dışa açık fonksiyon → requirePermission(...)
//   • HER API route handler'ı (GET/POST/...) → checkPermissionRoute(...)
//   • HER uygulama sayfası (app/(app)/**/page.tsx, app/musteri-fisi) →
//     requirePermissionPage(...)
// İstisnalar aşağıda AÇIKÇA listelenir (admin paneli kendi ADMIN_SECRET
// oturumunu kullanır → hasAdminSession(); public uçlar oturumsuzdur). Listede
// olmayan korumasız bir giriş noktası testi düşürür. Ayrıca bir action'ın
// anahtarı haritada yoksa tsc zaten yakalar (PermissionKey tipi).
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { withoutIp } from "../src/lib/audit-visibility";
import { join, relative, sep } from "node:path";

const ROOT = join(__dirname, "..", "src");

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "generated" || name === "node_modules") continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

const rel = (p: string) => relative(ROOT, p).split(sep).join("/");

/** Dışa açık fonksiyonlar + gövdeleri (bir sonraki üst seviye export'a kadar). */
function exportedFunctions(src: string): { name: string; body: string }[] {
  const re = /^export\s+(?:async\s+)?function\s+(\w+)|^export\s+const\s+(\w+)\s*=\s*(?:async\b|\()/gm;
  const hits: { name: string; at: number }[] = [];
  for (const m of src.matchAll(re)) hits.push({ name: m[1] ?? m[2], at: m.index ?? 0 });
  const tops = [...src.matchAll(/^export\s/gm)].map((m) => m.index ?? 0);
  return hits.map((h) => {
    const end = tops.find((t) => t > h.at) ?? src.length;
    return { name: h.name, body: src.slice(h.at, end) };
  });
}

const isUseServer = (src: string) => /^\s*(?:\/\/[^\n]*\n|\s)*["']use server["'];?/.test(src);

// --- İstisnalar (açık liste) ---
// Admin paneli: ADMIN_SECRET oturumu. Login/logout oturum açar/kapatır.
const ADMIN_SESSION_FREE = new Set(["app/admin/actions.ts#loginAdminAction", "app/admin/actions.ts#logoutAdminAction"]);
// Oturumsuz public uçlar (proxy.ts isPublicPath ile aynı küme).
const PUBLIC_ROUTES = new Set([
  "app/api/health/route.ts#GET", // Railway healthcheck
  "app/api/whatsapp/route.ts#POST", // Twilio webhook — X-Twilio-Signature ile doğrulanır
]);
const PUBLIC_ROUTE_FILES = new Set(["app/api/auth/[...nextauth]/route.ts"]); // NextAuth handler'ı
// Yalnız başka bir sayfaya redirect eden, veri çekmeyen sayfalar.
const REDIRECT_ONLY_PAGES = new Set(["app/(app)/raporlar/page.tsx", "app/(app)/sozlesmeler/page.tsx"]);

const files = walk(ROOT);
const problems: string[] = [];

// Admin katalog action'ları ince sarmalayıcıdır; oturum kontrolü paylaşılan
// managed-list-service.ts fonksiyonlarındadır. Yalnız GERÇEKTEN hasAdminSession()
// çağıran servis fonksiyonları "admin guard'lı" sayılır.
const ADMIN_SERVICE = "app/admin/managed-list-service.ts";
const adminGuardedHelpers = new Set(
  exportedFunctions(readFileSync(join(ROOT, ADMIN_SERVICE), "utf8"))
    .filter((fn) => /\bhasAdminSession\(/.test(fn.body))
    .map((fn) => fn.name)
);
const callsAdminGuard = (body: string) =>
  /\bhasAdminSession\(/.test(body) || [...adminGuardedHelpers].some((h) => new RegExp(`\\b${h}\\(`).test(body));
let actionCount = 0;
let routeCount = 0;
let pageCount = 0;

for (const f of files) {
  const r = rel(f);
  const src = readFileSync(f, "utf8");
  const isAdmin = r.startsWith("app/admin/");

  if (isUseServer(src)) {
    for (const fn of exportedFunctions(src)) {
      actionCount += 1;
      const id = `${r}#${fn.name}`;
      if (isAdmin) {
        if (ADMIN_SESSION_FREE.has(id)) continue;
        if (!callsAdminGuard(fn.body)) problems.push(`${id}: admin action hasAdminSession() çağırmıyor`);
        continue;
      }
      if (!/\brequirePermission\(/.test(fn.body)) problems.push(`${id}: requirePermission(...) yok`);
    }
  }

  if (/(^|\/)route\.ts$/.test(r) && r.startsWith("app/api/")) {
    if (PUBLIC_ROUTE_FILES.has(r)) continue;
    for (const fn of exportedFunctions(src)) {
      if (!/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(fn.name)) continue;
      routeCount += 1;
      const id = `${r}#${fn.name}`;
      if (PUBLIC_ROUTES.has(id)) continue;
      if (r.startsWith("app/api/admin/")) {
        if (!/\bhasAdminSession\(/.test(fn.body)) problems.push(`${id}: admin route hasAdminSession() çağırmıyor`);
        continue;
      }
      if (!/\bcheckPermissionRoute\(/.test(fn.body)) problems.push(`${id}: checkPermissionRoute(...) yok`);
    }
  }

  if (/(^|\/)page\.tsx$/.test(r) && (r.startsWith("app/(app)/") || r.startsWith("app/musteri-fisi/"))) {
    pageCount += 1;
    if (REDIRECT_ONLY_PAGES.has(r)) {
      if (/\bprisma\./.test(src)) problems.push(`${r}: redirect-only listesinde ama veri çekiyor`);
      continue;
    }
    if (!/\brequirePermissionPage\(/.test(src)) problems.push(`${r}: requirePermissionPage(...) yok`);
  }
}

console.log("guard kapsamı:");
test(`${actionCount} server action, ${routeCount} route handler, ${pageCount} sayfa korumalı`, () => {
  assert.deepEqual(problems, []);
});
test("tarama boş değil (yol/regex bozulmadı)", () => {
  assert.ok(actionCount >= 80, `action sayısı beklenenden az: ${actionCount}`);
  assert.ok(routeCount >= 10, `route sayısı beklenenden az: ${routeCount}`);
  assert.ok(pageCount >= 20, `sayfa sayısı beklenenden az: ${pageCount}`);
});
test("eski guard'lar hiçbir yerde kullanılmıyor (requireFinans, requireNonSatisPage)", () => {
  const offenders = files.filter((f) => /\b(requireFinans|requireNonSatisPage)\b/.test(readFileSync(f, "utf8")));
  assert.deepEqual(offenders.map(rel), []);
});test("elle rol karşılaştırması yok (rol kararları yalnız yetki haritasından)", () => {
  // İzinli yerler: haritanın kendisi; admin paneli (rol ATAR ve gösterir, uygulama
  // yetkisi değildir); WhatsApp alt sistemi (numaraya bağlı kendi FINANS/YONETICI
  // kuralı, uygulama girişinden bağımsız — bkz. .claude/rules/whatsapp.md).
  const ALLOWED = (r: string) => r === "lib/permissions.ts" || r.startsWith("app/admin/") || r === "lib/whatsapp-access.ts";
  const ROLE = `["'](?:YONETICI|FINANS|SATIS)["']`;
  const patterns = [
    new RegExp(`\\b\\w*[rR]ole\\s*(?:===|!==)\\s*${ROLE}`, "g"), // role / userRole === "FINANS"
    new RegExp(`${ROLE}\\s*(?:===|!==)\\s*[\\w.]*[rR]ole\\b`, "g"), // "FINANS" === user.role
    new RegExp(`\\[[^\\]]*${ROLE}[^\\]]*\\]\\s*\\.includes\\(`, "g"), // ["FINANS", ...].includes(role)
    new RegExp(`\\broles\\s*:\\s*\\[[^\\]]*${ROLE}`, "g"), // roles: ["FINANS"]
  ];
  const offenders: string[] = [];
  for (const f of files) {
    const r = rel(f);
    if (ALLOWED(r)) continue;
    const src = readFileSync(f, "utf8");
    for (const re of patterns) for (const m of src.matchAll(re)) offenders.push(`${r}: ${m[0]}`);
  }
  assert.deepEqual(offenders, []);
});
// Aranan metin parçalardan kurulur ki bu dosyanın kendisi depo genelindeki grep'e takılmasın.
const TEMP_MARKER = ["GEÇİCİ", "(2026-09-11)"].join(" ");
test("eski geçici SATIS işareti kalmadı", () => {
  const offenders = files.filter((f) => readFileSync(f, "utf8").includes(TEMP_MARKER));
  assert.deepEqual(offenders.map(rel), []);
});

test("hassas dosyalar yalnız /api/dosyalar üzerinden (yetki + audit) açılıyor", () => {
  // Pasaport, üretilen/imzalı sözleşme ve imza sirküleri hiçbir sayfada/action'da
  // presign edilmez; yalnız api/dosyalar route'u kendi yetki anahtarıyla presign eder.
  const SENSITIVE =
    /\b(?:safePresign|getPresignedDownloadUrl)\(\s*[\w.?]*(?:passportPdfKey|signatureCircularKey|\bg\.fileKey|\bu\.fileKey)\b/g;
  const offenders: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(SENSITIVE)) offenders.push(`${rel(f)}: ${m[0]}`);
  }
  assert.deepEqual(offenders, []);

  const route = files.find((f) => rel(f).replace(/\\/g, "/").endsWith("api/dosyalar/[tur]/[id]/route.ts"));
  assert.ok(route, "api/dosyalar route'u bulunamadı");
  const src = readFileSync(route, "utf8");
  for (const [kind, key] of [
    ["pasaport", "customer.passport.download"],
    ["uretilen-sozlesme", "contract.download"],
    ["imzali-sozlesme", "contract.download"],
    ["imza-sirkuleri", "definitions.view"],
  ] as const) {
    const block = src.slice(src.indexOf(`${kind.includes("-") ? `"${kind}"` : kind}:`));
    assert.ok(block.length > 0 && block.includes(`permission: "${key}"`), `${kind} → ${key}`);
    assert.ok(block.indexOf(`permission: "${key}"`) < block.indexOf("async load"), `${kind} anahtarı yanlış`);
  }
  assert.ok(src.includes("checkPermissionRoute(kind.permission)"));
  assert.ok(src.includes('action: "DOWNLOAD"'));
});

test("audit IP'si yalnız admin panelinde: uygulama içi log ekranı ve dışa aktarımı IP taşımaz", () => {
  const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
  const list = read("app/(app)/log-kayitlari/actions.ts");
  const exp = read("app/api/log-kayitlari/disa-aktar/route.ts");
  for (const [name, src] of [["log-kayitlari/actions.ts", list], ["log-kayitlari/disa-aktar", exp]] as const) {
    assert.ok(/omit:\s*\{\s*ipAddress:\s*true/.test(src), `${name}: ipAddress omit edilmeli`);
    const code = src.replace(/\/\/[^\n]*/g, "").replace(/omit:\s*\{[^}]*\}/g, "");
    assert.ok(!/\bipAddress\b/.test(code), `${name}: ipAddress okunmamalı`);
  }
  assert.ok(/metadata:\s*withoutIp\(r\.metadata\)/.test(list), "liste metadata.ip'yi ayıklamalı");
  // the in-app client never renders an IP
  assert.ok(!/ipAddress|\bIP\b/.test(read("app/(app)/log-kayitlari/log-kayitlari-client.tsx")));
  // admin surfaces DO show it
  assert.ok(read("app/admin/logs/logs-client.tsx").includes("row.ipAddress"));
  assert.ok(read("app/api/admin/logs/export/route.ts").includes('"IP Adresi": l.ipAddress'));
  assert.deepEqual(withoutIp({ kind: "x", ip: "1.2.3.x", rowCount: 2 }), { kind: "x", rowCount: 2 });
  assert.equal(withoutIp(null), null);
  assert.deepEqual(withoutIp(["ip"]), ["ip"]);
});

console.log(`\n${passed} test geçti.`);
