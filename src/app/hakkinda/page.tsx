import { requireUserPage } from "@/lib/guards";
import { HakkindaClient } from "./hakkinda-client";

export const dynamic = "force-dynamic";

export default async function HakkindaPage() {
  await requireUserPage();

  return (
    <div className="legacy-theme dark bg-background text-foreground">
      <HakkindaClient />
    </div>
  );
}
