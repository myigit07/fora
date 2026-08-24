// Yetim Turbopack dev "build worker" süreçlerini `next dev` başlamadan önce temizler.
//
// Kök neden: Windows'ta Turbopack, dev sunucusu kapandığında `.next/dev/build/*.js`
// worker node süreçlerini arkada canlı bırakıyor (temiz kapatılmayan her `npm run dev`
// sonrası). Bunlar oturumdan oturuma birikip bir fork-bomb'a dönüşüyor; RAM/commit'i
// tüketip tüm makineyi donduruyor (bkz. CLAUDE.md ve hafıza: project-dev-forkbomb-oom).
//
// Bu betik `predev` olarak koşar: yalnızca komut satırı `.next\dev\build` içeren node
// süreçlerini öldürür — Claude Code / MCP / başka node süreçlerine ASLA dokunmaz.
// Yeni dev sunucusu bu betikten SONRA başladığı için aktif dev'i etkilemez.

const os = require("node:os");
const { execFileSync } = require("node:child_process");

// Windows dışında Turbopack worker'larını process-group ile kendisi topluyor — no-op.
if (os.platform() !== "win32") {
  process.exit(0);
}

// PowerShell: adı node.exe ve komut satırı `.next\dev\build` eşleşen süreçleri öldür.
// Regex'te `.` herhangi bir karakteri (backslash dâhil) eşler → ayraç kaçışı gerekmez.
const script = [
  "$w = Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" |",
  "  Where-Object { $_.CommandLine -match '\\.next.dev.build' };",
  "if ($w) {",
  "  $w | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} };",
  "  Write-Output ('[dev-clean] ' + @($w).Count + ' yetim Turbopack worker temizlendi.')",
  "} else {",
  "  Write-Output '[dev-clean] Yetim worker yok.'",
  "}",
].join(" ");

try {
  const out = execFileSync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
    { encoding: "utf8", timeout: 30000 }
  );
  process.stdout.write(out);
} catch (err) {
  // Temizlik en iyi çabadır — başarısız olursa dev başlamasını ENGELLEME.
  console.error("[dev-clean] uyarı: temizlik atlandı:", err.message);
}

process.exit(0);
