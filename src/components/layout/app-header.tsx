import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./user-menu";

export function AppHeader({
  userName,
  userRole,
}: {
  userName: string;
  userRole: string;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b bg-background/80 px-4 backdrop-blur-sm supports-backdrop-filter:bg-background/60">
      <div className="flex items-center gap-2">
        <MobileNav />
      </div>
      <UserMenu name={userName} role={userRole} />
    </header>
  );
}
