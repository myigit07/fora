import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// The JWT only carries isActive/role as of login time. Re-verifying against
// the DB on every call means a deactivation or role change (via
// /tanimlar/kullanicilar or /admin) takes effect immediately instead of
// waiting out the token's maxAge.
export async function getCurrentUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, companyId: true, role: true, isActive: true },
  });
  if (!dbUser || !dbUser.isActive) {
    return null;
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    companyId: dbUser.companyId,
    role: dbUser.role,
  };
}
