# Claude Code araçları (bu geliştirme makinesi)

## codebase-memory graf yenileme (post-commit hook)
- `scripts/hooks/post-commit` her commit'ten sonra arka planda
  `codebase-memory-mcp cli index_repository --name MFP --mode fast` çalıştırır (hash-artımlı,
  saniyenin altında, git'e dokunmaz, push edilmez). Binary yoksa sessizce atlanır.
- Windows'ta ASCII olmayan bir ev dizini (ör. `C:\Users\Göçer`) graf DB yazıcısını bozar; hook bu
  yüzden ev dizininin 8.3 kısa yolunu Windows FSO ile çözüp onunla çalıştırır (ASCII ev dizininde
  zararsız eşdeğer). `.mcp.json`'daki `USERPROFILE`/`HOME` geçersiz kılması aynı nedenledir.
- Çıktı: `.git/codebase-memory-refresh.log`. Elle yeniden indekslemeye gerek yok.

## ECC referans kuralları
ECC eklentisinden `~/.claude/rules/ecc/` altına kurulu statik referanslar (otomatik yüklenmez,
ilgili alanda okunur):
- `common/` — dil bağımsız (kod stili, git, test, güvenlik, code review)
- `typescript/` — tüm `*.ts`
- `react/` — tüm `*.tsx` (`src/components/`, `src/app/`)

Projeye yansıtılmış skill'ler (`.claude/skills/`): `prisma-patterns`, `react-patterns`,
`react-performance`, `motion-foundations`, `motion-patterns`, `database-migrations`, `ui-ux-pro-max`.
