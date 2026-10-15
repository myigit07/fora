// Liste filtreleri — URL yerine sekmenin sessionStorage'ında. Geri dönüşte ve
// sayfa yenilemede korunur; sekme kapanınca, yeni sekmede ve çıkışta yoktur.
// Tüm anahtarlar LIST_FILTER_PREFIX ile başlar (çıkışta toplu temizlik için).

export const LIST_FILTER_PREFIX = "fora:liste-filtre:";

// Kayıtlı filtre varken ilk HTML'de <html>'e konan işaret: sonuçlar gizlenip
// iskelet gösterilir (globals.css), filtresiz veri bir an bile görünmez.
export const LIST_RESTORE_ATTR = "data-list-restore";

export function listFilterKey(list: string) {
  return `${LIST_FILTER_PREFIX}${list}`;
}

export function readListFilters<T>(list: string): T | null {
  try {
    const raw = sessionStorage.getItem(listFilterKey(list));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeListFilters(list: string, value: unknown | null) {
  try {
    if (value === null) sessionStorage.removeItem(listFilterKey(list));
    else sessionStorage.setItem(listFilterKey(list), JSON.stringify(value));
  } catch {
    // Depolama kapalı/dolu — filtre yalnız bu görüntülemede geçerli kalır.
  }
}

export function clearAllListFilters() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(LIST_FILTER_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch {
    // yoksay
  }
}

export function endListRestore() {
  document.documentElement.removeAttribute(LIST_RESTORE_ATTR);
}

// Sunucu sayfasının ilk HTML'ine gömülen betik (hydration'dan önce çalışır).
export function listRestoreScript(list: string) {
  const key = JSON.stringify(listFilterKey(list));
  const attr = JSON.stringify(LIST_RESTORE_ATTR);
  return `try{if(sessionStorage.getItem(${key}))document.documentElement.setAttribute(${attr},"1")}catch(e){}`;
}
