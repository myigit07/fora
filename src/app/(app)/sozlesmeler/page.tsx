import { redirect } from "next/navigation";

// The Sözleşme list lives at /satislar ("Satış Sözleşmeleri"); the bare
// /sozlesmeler path just forwards there. Individual contracts are at
// /sozlesmeler/[id].
export default function SozlesmelerIndex() {
  redirect("/satislar");
}
