// Satış formundan "Yeni Satış Temsilcisi Ekle" ile sadece isimle oluşturulan
// kayıtlar gerçek User satırlarıdır; giriş yapamamaları e-postanın bu yer
// tutucu alan adında olması ve şifrenin rastgele (bilinemez) üretilmesiyle
// sağlanır. Admin, Tanımlar > Kullanıcılar'dan e-posta/şifre vererek kaydı
// gerçek hesaba çevirebilir.
export const PASSIVE_USER_EMAIL_DOMAIN = "pasif.fora.local";

export function isPassiveUserEmail(email: string): boolean {
  return email.endsWith(`@${PASSIVE_USER_EMAIL_DOMAIN}`);
}
