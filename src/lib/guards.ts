import { getCurrentUser } from "@/lib/session";

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("Oturum bulunamadı.");
  }
  return user;
}

export async function requireFinans() {
  const user = await requireUser();
  if (user.role !== "FINANS") {
    throw new Error("Bu işlem için yetkiniz yok.");
  }
  return user;
}
