import { requireUser } from "@/lib/guards";
import { HakkindaClient } from "./hakkinda-client";

export const dynamic = "force-dynamic";

export default async function HakkindaPage() {
  await requireUser();

  return (
    <div className="dark flex min-h-dvh items-center justify-center bg-background px-4 text-foreground">
      <HakkindaClient />
    </div>
  );
}
