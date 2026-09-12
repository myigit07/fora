# Sözleşme Şablonu Etiketleri (Word `.docx`)

Bu doküman, Firma Kartından yüklenen Word (`.docx`) sözleşme şablonlarında
kullanabileceğiniz etiketleri (placeholder) listeler. Etiketler
[docxtemplater](https://docxtemplater.com/) sözdizimiyle yazılır: tekli alan
`{etiket_adi}`, döngü `{#liste} ... {/liste}` şeklindedir.

İki tür şablon vardır ve her firma her türden **bir adet aktif** şablon tutabilir:

| Tür | Nereden kullanılır | Kapsam |
|---|---|---|
| **TEKLI** — Tekli Sözleşme Şablonu | Satış Kartı → "Sözleşme Oluştur" | Tek daire / tek satış |
| **TOPLU** — Toplu Sözleşme Şablonu | Müşteri Kartı → "Toplu Sözleşme Oluştur" | Bir müşterinin birden fazla dairesi tek sözleşmede |

> Boş bırakılan alanlar hata vermez — dolmayan etiket boş string olarak render
> edilir (`nullGetter`), belgede elle doldurabilirsiniz. Bilinmeyen (listede
> olmayan) bir etiket de hataya yol açmaz, boş kalır.

---

## 1. TEKLI — Tekli Sözleşme Şablonu

### Tekli alanlar

**Gayrimenkul (Daire + Proje)**
```
{proje_adi} {daire_no} {kat} {daire_tipi} {cephe} {brut_alan}
{il} {ilce} {mahalle} {ada} {parsel} {adres}
```

**Alıcı (Müşteri)** — v2: alıcılar artık **`{#alicilar}` döngüsüyle** listelenir (aşağıdaki
"Döngüler" bölümüne bakın). Her alıcı KENDİ tam bilgi bloğuyla tekrar eder; **eski tekil
`{alici_*}` etiketleri (`{alici_ad_soyad}`, `{alici_ulke}`, …) v2 şablonlarından
kaldırıldı.** Döngü içi alan adları `alici_` öneki olmadan yazılır:
```
{ad_soyad} {ulke} {pasaport_no} {anne_adi} {baba_adi} {adres} {telefon} {email}
```

**Acente** (yalnızca "Acente İle Satış" kanalında dolar; diğer kanallarda boş)
```
{acente_adi} {acente_yetkili} {acente_adres} {acente_telefon}
```

`{acente_var}` = bu satış acenteli mi (boolean). Tüm Emlakçı/Acente bölümünü
**doğrudan satışlarda tamamen gizlemek** için bloğu koşula alın (kat planındaki
`{#kat_plani_var}` ile aynı desen):
```
{#acente_var}
... Emlakçı / Acente bölümü (başlıklar dahil) ...
{/acente_var}
```
Doğrudan satışta (`FIRMA_DIREKT` / `FIRMA_TEMSILCISI_DIREKT`) `{#acente_var}`
bloğu hiç render edilmez — sadece alanlar değil, blok başlıkları da çıkmaz.

> **v2:** `{#acente_var}` bloğu artık İKİ yeri sarar: (1) üstteki **EMLAKÇI bilgi
> tablosu** ve (2) **9. İMZA** bölümündeki **9.1 / 9.2** maddeleri (`{acente_adi}`
> içerir). Acentesiz bir satışta ikisi de tamamen kaybolur; imza bloğu 9.3'ten
> devam eder. (Tekli ve Toplu şablonlar bu konuda artık birebir aynı desendedir.)

**Satıcı (Firma)**
```
{firma_adi} {firma_yetkili} {firma_adres} {firma_telefon} {firma_email}
```
`{firma_yetkili}` = bu satışın **Firma Yetkilisi** (Firma Kartındaki "Firma
Yetkilileri" havuzundan seçilir; Satış Temsilcisi'nden farklı bir alandır).

**Fiyat / Teslim**
```
{satis_fiyati} {teslim_tarihi} {gecikme_ceza_tutari} {masraf_kim_oder} {masraf_kim_oder_ru}
```
- `{gecikme_ceza_tutari}` = Satış Kartındaki "Teslim Gecikmesi Ceza Tutarı"
  (girilmemişse boş).
- `{masraf_kim_oder}` (döngü DIŞINDA) = satışın **genel masraf ödeyeni**
  (Alıcı/Satıcı) — tek atama; Satış formundaki "Masrafları Kim Öder" alanından
  gelir. ⚠️ Aynı ad `{#masraflar}` döngüsü İÇİNDE farklı anlama gelir (aşağıya
  bakın): döngü içinde satır bazlı ödeyeni verir, döngü dışında satış geneli
  atamayı verir.
- `{masraf_kim_oder_ru}` = aynı değerin **Rusça** karşılığı (Alıcı→Покупатель,
  Satıcı→Продавец) — çift dilli şablonun Rusça tarafı için. Girilmemişse boş.
  Sabit 2 değerli çeviri (katalog değil).

### Döngüler

```
{#alicilar}{ad_soyad} — {ulke} — {pasaport_no} — {anne_adi} — {baba_adi} — {adres} — {telefon} — {email}{/alicilar}
{#taksitler}{taksit_tarihi} — {taksit_tutari}{/taksitler}
{#masraflar}{masraf_adi} — {masraf_kim_oder} — {masraf_kim_oder_ru} — {masraf_tutari}{/masraflar}
{#esyalar}{esya_adi} — {esya_adi_ru}{/esyalar}
{#site_ozellikleri}{ozellik_adi} — {ozellik_adi_ru}{/site_ozellikleri}
{#dukkan_ozellikleri}{ozellik_adi} — {ozellik_adi_ru}{/dukkan_ozellikleri}
```

> **v2:** `{#alicilar}` = sözleşmenin **TÜM alıcıları**, her biri için **tam bilgi
> bloğuyla** (`{ad_soyad}` / `{ulke}` / `{pasaport_no}` / `{anne_adi}` / `{baba_adi}` /
> `{adres}` / `{telefon}` / `{email}` — `alici_` öneki YOK). Genelde ALICI tablosunun
> tamamını `{#alicilar}...{/alicilar}` içine alırsınız; blok her alıcı için tekrar eder
> (tek alıcı → tek blok). Eski tekil `{alici_*}` etiketleri kaldırıldı. (Geriye uyum:
> motor her satıra `{alici_ad_soyad}` ve `{pay_yuzdesi}`'ni de yazar; yeni v2 şablonları
> bunları kullanmaz, R2'de duran eski şablonlar bozulmasın diye tutulur.)

> `{#masraflar}` İÇİNDEKİ `{masraf_kim_oder}` = o **masraf satırının** ödeyeni
> (her `SaleExpenseItem`'in kendi Alıcı/Satıcı değeri). Döngü dışındaki aynı
> etiket ise satış geneli tek atamadır (yukarı bkz). İkisi çakışmaz — Word
> döngü kapsamı içeride satır değerini, dışarıda satış değerini gösterir.
> `{masraf_kim_oder_ru}` (döngü içinde) = o satır ödeyeninin **Rusça** karşılığı
> (çift dilli masraf tablosu için; kullanılmıyorsa boş kalır, zararsızdır).

> `{esya_adi_ru}` = eşyanın **Rusça adı** (Daire Özellikleri kataloğundaki "Rusça
> Adı" alanı, /admin'den girilir); `{ozellik_adi_ru}` = site/dükkan özelliğinin
> **Rusça adı** (Site Özellikleri / Dükkan Özellikleri kataloğu). Hepsi opsiyoneldir —
> girilmemişse boş kalır, şablonu bozmaz. Kullanmak istemiyorsanız etiketi hiç
> koymayabilirsiniz.

> `{#dukkan_ozellikleri}` = projenin **Dükkan özellikleri** listesi (Proje
> Kartında seçilir; kaynak = /admin'deki şirket "Dükkan Özellikleri" kataloğu).
> `{#site_ozellikleri}` ile birebir aynı yapıdadır. Şablondaki eski **sabit metin**
> "8.2. DÜKKAN ÖZELLİKLERİ" bölümünün yerini alır — artık veriye bağlıdır.

### Firma banka hesapları (döngü)

Firmanın (Firma Kartındaki) banka hesapları — **firma seviyesi** (satışa değil
firmaya ait). Alıcının ödeme yapacağı hesaplar burada listelenir:

```
{#firma_banka_hesaplari}{banka_adi} — {sube_adi} — {swift_kodu} — {hesap_adi} — {iban} — {banka_adres} — {para_birimi}{/firma_banka_hesaplari}
```

- `{banka_adi}` = Banka Adı, `{sube_adi}` = Şube Adı, `{swift_kodu}` = Swift
  (opsiyonel), `{hesap_adi}` = Hesap Adı (opsiyonel), `{iban}` = IBAN,
  `{banka_adres}` = Banka Adresi (opsiyonel), `{para_birimi}` = para birimi
  (TRY/USD/EUR/GBP/RUB).
- Firmanın hiç banka hesabı yoksa döngü **boş** render edilir (satır çıkmaz, hata olmaz).

> ⚠️ **Etiket adı değişikliği:** Eski tek `{banka_adi_sube}` etiketi **kaldırıldı**;
> yerine ayrı `{banka_adi}` + `{sube_adi}` geldi ve yeni `{hesap_adi}` +
> `{banka_adres}` eklendi. Mevcut `.docx` şablonlarını yeni etiketlerle
> güncelleyin. (`{banka_adi_sube}` şablonda kalırsa boş render edilir — hata vermez.)

### Kat planı (görsel) — son sayfa

Dairenin **kat planı görselini** (Daire Kartındaki "Daire planı") sözleşmenin
**son sayfasına** eklemek için, şablonun sonuna koşullu bir blok ekleyin:

```
{#kat_plani_var}
EK-2 KAT PLANI
{%kat_plani}
{/kat_plani_var}
```

- `{%kat_plani}` = kat planı görseli (sayfaya sığacak şekilde, en-boy oranı
  korunarak, ortalanmış — kırpılmaz). `%` işareti görsel etiketidir.
- `{#kat_plani_var}...{/kat_plani_var}` bloğu, **yalnızca yüklenmiş bir görsel
  plan varsa** render edilir; yoksa tüm blok atlanır (boş sayfa/hata olmaz).
- ⚠️ **Yalnızca resim (PNG/JPG) planlar gömülür.** Plan **PDF** ise gömülmez,
  bloklamayan bir uyarı verilir ve sözleşme yine oluşturulur.

---

## 2. TOPLU — Toplu Sözleşme Şablonu

Müşteri seviyesindeki alanlar (alıcı + firma) **üst seviyede tekli** kalır; her
daire ise `{#daireler}` döngüsünün bir elemanıdır ve **kendi** daire bilgilerini +
**kendi iç içe** taksit/masraf/eşya/site listelerini taşır.

### Üst seviye tekli alanlar

**Alıcı (Müşteri)** — v2: üst seviyede `{#alicilar}` döngüsü, her alıcı **tam bilgi
bloğuyla**
```
{#alicilar}{ad_soyad} — {ulke} — {pasaport_no} — {anne_adi} — {baba_adi} — {adres} — {telefon} — {email}{/alicilar}
```

> **v2:** Üst seviye `{#alicilar}` = sözleşmedeki tüm dairelerin alıcılarının
> **birleşimi** (her alıcı bir kez, `customerId` ile tekilleştirilir), her biri **tam
> bilgi bloğuyla** (`{ad_soyad}`/`{ulke}`/… — Tekli ile aynı alan adları). Eski tekil
> `{alici_*}` etiketleri kaldırıldı. **Daire başına ayrı alıcı listesi yoktur** (v2:
> alıcı listesi sözleşme genelinde tekdüzedir), bu yüzden `{#daireler}` döngüsünün İÇİNDE
> artık `{#alicilar}` bulunmaz.

**Satıcı (Firma)** — tüm daireler için ortak
```
{firma_adi} {firma_yetkili} {firma_adres} {firma_telefon} {firma_email}
```
`{firma_yetkili}` = **üst seviyede** artık dolar (birden çok dairede ortak Yetkili
tek gösterilir). Kaynak: sözleşmedeki **ilk** (en erken sözleşme tarihli) satışın
**Firma Yetkilisi**. Not: her daire kendi `{firma_yetkili}`'sini döngü İÇİNDE de
taşır — daire başına farklıysa döngü içinde kullanabilirsiniz.

**Firma banka hesapları** (firma seviyesi, üst seviyede — `{#daireler}` dışında)
```
{#firma_banka_hesaplari}{banka_adi} — {sube_adi} — {swift_kodu} — {hesap_adi} — {iban} — {banka_adres} — {para_birimi}{/firma_banka_hesaplari}
```
Tekli şablondaki ile aynı (6 ayrı alan); firma hesabı yoksa boş render edilir.

**Emlakçı / Acente** — üst seviyede **tekil** (tekli şablonla **birebir** aynı düzen)
```
{#acente_var}
{acente_adi} {acente_yetkili} {acente_adres} {acente_telefon}
{/acente_var}
```
Emlakçı bölümü artık **üst seviyededir** (`{#daireler}` DIŞINDA), tekli şablondaki
gibi. Seçilen dairelerin acentesi tek kaynaktan çözülür (kimlik = `agentId`, isim
değil):
- **Tüm daireler aynı acente** → `{#acente_var}` açılır, o acentenin bilgileriyle dolar.
- **Hiçbir dairede acente yok** (doğrudan satış) → `{#acente_var}` boştur (bölüm gizli) —
  tekli doğrudan satışla aynı davranış.
- **Daireler arasında acente farklı/eksik** → oluşturmadan önce (Müşteri Kartı → Toplu
  Sözleşme Oluştur) **engellemeyen** bir uyarı çıkar ve kullanıcı seçer: *"İlk satışın
  acente bilgisini kullan"* (en erken sözleşme tarihli, acentesi olan daire) **veya**
  *"Boş bırak"* (`{#acente_var}` açık kalır ama alanlar boş — Word'de elle doldurulur).

**Özet (kolaylık alanları)**
```
{daire_adedi}          → sözleşmedeki daire sayısı
{toplam_satis_fiyati}  → seçilen dairelerin satış fiyatı toplamı
```

### Ödeme planı — ORTAK vs DAIRE_BAZLI (v2)

Toplu şablonun "SATIŞ FİYATI VE ÖDEME PLANI" bölümü, sözleşmenin ödeme moduna göre
**iki koşullu üst-seviye dala** ayrılır (birbirini dışlar):
```
{#ortak_mi}
  {#daire_fiyatlari}{daire_no} : {fiyat}{/daire_fiyatlari}
  TOPLAM : {toplam_satis_fiyati}
  {#taksitler}{taksit_tarihi} — {taksit_tutari}{/taksitler}   → PAYLAŞILAN (sözleşme) plan
{/ortak_mi}

{#daireler}
  ...
  {#daire_bazli_mi}
    {satis_fiyati}
    {#taksitler}{taksit_tarihi} — {taksit_tutari}{/taksitler}   → bu dairenin KENDİ planı
  {/daire_bazli_mi}
  ...
{/daireler}
```

- `{#ortak_mi}` / `{#daire_bazli_mi}` = üst-seviye boolean'lar. `ortak_mi`, sözleşmenin
  `paymentEntryMode`'u **ORTAK** ise `true`'dur — yalnızca bundle'daki **tüm daireler TEK
  bir sözleşmeye** aitse. Müşteri Kartı'ndan gelen **çok-sözleşmeli** toplu üretimde (veya
  karışık modda) daima `daire_bazli_mi=true` olur — farklı sözleşmelerin planları tek bir
  "ortak toplam" altında birleştirilmez.
- `daire_bazli_mi` `{#daireler}` döngüsünün İÇİNDE kullanılsa da üst-seviyede tanımlıdır;
  docxtemplater bulamadığı etiketi üst kapsamda arar, dolayısıyla her dairede doğru çalışır.
- **ORTAK dalı** (döngü DIŞINDA, bir kez): `{#daire_fiyatlari}` her daireyi
  `{daire_no} : {fiyat}` olarak listeler, `{toplam_satis_fiyati}` toplamı verir; üst-seviye
  `{#taksitler}` = **sözleşme-seviyesi paylaşılan taksit planı** (`Installment.contractId`
  dolu, `saleId` boş). ORTAK modda daireler döngüsündeki per-daire fiyat/taksit gizlenir.
- **DAIRE_BAZLI dalı** (`{#daireler}` İÇİNDE, her daire için): `{satis_fiyati}` + o dairenin
  KENDİ `{#taksitler}`'i (per-Sale taksitler). ORTAK modda bunlar `{#daire_bazli_mi}` false
  olduğu için render edilmez.
- `{fiyat}` ve `{toplam_satis_fiyati}` `{satis_fiyati}` ile aynı biçimdedir (`€ 460.000`).

### `{#daireler}` döngüsü

Her daire elemanı aşağıdaki alanları ve iç içe döngüleri içerir:

```
{#daireler}
  {daire_sira}                          → 1, 2, 3 ... (sıra numarası)
  {proje_adi} {daire_no} {kat} {daire_tipi} {cephe} {brut_alan}
  {il} {ilce} {mahalle} {ada} {parsel} {adres}
  {teslim_tarihi} {gecikme_ceza_tutari} {masraf_kim_oder} {masraf_kim_oder_ru}
  {firma_yetkili}                       → bu satışın Firma Yetkilisi

  {#daire_bazli_mi}                      → yalnızca DAIRE_BAZLI modda (ORTAK'ta gizli)
    {satis_fiyati}
    {#taksitler}{taksit_tarihi} — {taksit_tutari}{/taksitler}   → bu dairenin KENDİ planı
  {/daire_bazli_mi}
  {#masraflar}{masraf_adi} — {masraf_kim_oder} — {masraf_kim_oder_ru} — {masraf_tutari}{/masraflar}
  {#esyalar}{esya_adi} — {esya_adi_ru}{/esyalar}
  {#site_ozellikleri}{ozellik_adi} — {ozellik_adi_ru}{/site_ozellikleri}
  {#dukkan_ozellikleri}{ozellik_adi} — {ozellik_adi_ru}{/dukkan_ozellikleri}

  {#son_daire_degil}<<sayfa sonu>>{/son_daire_degil}   → son daire HARİÇ her dairede
{/daireler}
```

#### Daireler arasına sayfa sonu (`{#son_daire_degil}`)

`son_daire_degil` her daire elemanında bulunan bir **boolean** alandır: dizideki
**son daire hariç** her daire için `true`, son daire için `false`. Amacı: her
dairenin içeriğinden sonra bir sayfa sonu koyup **sonuncudan sonra koymamak** —
böylece sözleşmenin sonunda boş bir sayfa oluşmaz.

Kullanım — sayfa sonu içeren bir paragrafı bu koşula sarın ve her dairenin
içeriğinin **en sonuna**, `{/daireler}`'den hemen **önce** yerleştirin:

```
{#daireler}
  ... (dairenin tüm içeriği: bilgiler, taksitler, masraflar, özellikler) ...

  {#son_daire_degil}
  <bu paragrafa Word'de "Önce Sayfa Sonu Ekle" özelliği verilmiş bir boş paragraf,
   ya da Ctrl+Enter ile eklenmiş bir sayfa sonu>
  {/son_daire_degil}
{/daireler}
```

Böylece 1., 2. ... dairelerden sonra sayfa sonu gelir, **son daireden sonra
gelmez**. (`{%kat_plani}` görselleri zaten `{/daireler}` sonrasındaki ayrı
`{#kat_planlari}` döngüsünde olduğundan bundan etkilenmez.)

> **Not:** Alıcılar (`{#alicilar}`) ve `{firma_adi/adres/telefon/email}` **üst
> seviyededir** — bunları döngü **dışında** kullanın (v2: daire başına ayrı alıcı
> listesi yoktur). Döngü içinde daireye özgü
> alanları (`{daire_no}`, `{satis_fiyati}`, taksit/masraf listeleri) kullanın;
> bunlar daireden daireye değişir. **Emlakçı/Acente artık döngü içinde DEĞİL** —
> üst seviyede tekildir (yukarı bkz.); `{acente_*}` alanları `{#daireler}`
> elemanlarından kaldırıldı. (Eski bir şablon hâlâ döngü içinde `{acente_*}`
> kullanıyorsa docxtemplater üst seviyedeki değere düşer, yani her dairede aynı tek
> acente görünür — bozulmaz.)

### Kat planları (görsel) — en sonda, ayrı döngü

Toplu sözleşmede tüm kat planları belgenin **en sonunda**, **`{/daireler}`
bloğundan SONRA**, her daire için bir sayfa olacak şekilde **ayrı bir döngüde**
yer alır (dairelerin arasına serpiştirilmez):

```
{#kat_planlari}
{daire_baslik}
{%kat_plani}
{/kat_planlari}
```

- `{daire_baslik}` = "1. Daire — Proje Adı / D34" (daire sırasında).
- `{%kat_plani}` = o dairenin kat planı görseli (sayfaya sığar, kırpılmaz).
- Döngü **yalnızca görsel planı olan** daireleri içerir (daire sırasında);
  planı olmayan/PDF olan daireler atlanır — boş sayfa/hata olmaz.
- Her `{%kat_plani}` sonrasına bir **sayfa sonu** koyarsanız her plan ayrı sayfaya
  gelir. Bu döngüyü `{/daireler}`'den sonra, şablonun en sonuna yerleştirin.
- ⚠️ **Yalnızca resim (PNG/JPG) planlar gömülür**; PDF planlar için bloklamayan
  uyarı verilir.

### Word'de döngü yazımı ipuçları

- `{#daireler}` ve `{/daireler}` etiketlerini, tekrarlanmasını istediğiniz bloğun
  **başına ve sonuna** (kendi paragrafında ya da bir tablo satırında) koyun.
- İç içe döngüler (`{#taksitler}` vb.) `{#daireler}` bloğunun **içinde** yer almalı.
- Taksit/masraf gibi listeleri **tablo satırı** olarak tekrarlatmak için döngü
  etiketlerini tablonun ilgili satır hücrelerine yazın (paragraf döngüsü açık).

---

## Alan kaynakları (özet)

| Etiket grubu | Kaynak |
|---|---|
| `proje_*`, `il/ilce/mahalle/ada/parsel/adres`, `teslim_tarihi`, `{#site_ozellikleri}`, `{#dukkan_ozellikleri}` | Proje Kartı |
| `daire_no/kat/daire_tipi/cephe/brut_alan` | Daire Kartı |
| `{#alicilar}` ({ad_soyad}/{ulke}/{pasaport_no}/{anne_adi}/{baba_adi}/{adres}/{telefon}/{email}) | Müşteri Kartı (sözleşmenin tüm alıcıları) |
| `firma_adi/adres/telefon/email` | Firma Kartı |
| `firma_yetkili` | Satışın "Firma Yetkilisi" (Firma Kartı → Firma Yetkilileri havuzundan; TOPLU'da üst seviyede ilk satışın yetkilisi) |
| `acente_*`, `acente_var` | Acente Kartı / Satış Kanalı (yalnız "Acente İle Satış") |
| `satis_fiyati/gecikme_ceza_tutari/masraf_kim_oder` + `masraf_kim_oder_ru` (satış geneli), `{#taksitler}`, `{#masraflar}` ({masraf_kim_oder}/{masraf_kim_oder_ru} satır bazlı), `{#esyalar}` ({esya_adi}) | Satış Kartı |
| `masraf_kim_oder_ru` (Rusça: Alıcı→Покупатель, Satıcı→Продавец) | Sabit çeviri (`EXPENSE_PAYER_RU_LABELS`, katalog değil) |
| `{esya_adi_ru}` (eşyanın Rusça adı) | Daire Özellikleri kataloğu "Rusça Adı" (/admin) |
| `{ozellik_adi_ru}` (site özelliğinin Rusça adı) | Site Özellikleri kataloğu "Rusça Adı" (/admin) |
| `{ozellik_adi_ru}` (dükkan özelliğinin Rusça adı) | Dükkan Özellikleri kataloğu "Rusça Adı" (/admin) |
| `{%kat_plani}` / `{#kat_plani_var}` / `{#kat_planlari}` (kat planı görseli) | Daire Kartı "Daire planı" (R2) — yalnız PNG/JPG gömülür, PDF gömülmez |
| `{#firma_banka_hesaplari}` ({banka_adi}/{sube_adi}/{swift_kodu}/{hesap_adi}/{iban}/{banka_adres}/{para_birimi}) | Firma Kartı Banka Hesapları (`CompanyBankAccount`) — firma seviyesi |
| `daire_adedi`, `toplam_satis_fiyati`, `daire_sira`, `son_daire_degil` | Toplu sözleşme türetilmiş alanları (`son_daire_degil` = son daire hariç `true`, daireler arası sayfa sonu için) |

Tüm para alanları `€ 460.000` biçiminde (Türkçe binlik ayraç) yazılır.
