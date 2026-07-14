import { requireUser } from "@/lib/guards";
import { HakkindaClient } from "./hakkinda-client";

export const dynamic = "force-dynamic";

export default async function HakkindaPage() {
  await requireUser();

  return (
    <div className="dark bg-background text-foreground">
      <HakkindaClient />
    </div>
  );
}
