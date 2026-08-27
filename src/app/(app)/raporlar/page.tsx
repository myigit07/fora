import { redirect } from "next/navigation";

// Raporlar is now split into five dedicated routes (see the sidebar). The old
// tabbed index redirects to the first report so bookmarks/links to /raporlar
// keep working.
export default function RaporlarPage() {
  redirect("/raporlar/satis");
}
