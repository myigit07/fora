import type { Role } from "@/generated/prisma/client";

declare module "next-auth" {
  interface User {
    id: string;
    companyId: string;
    role: Role;
  }

  interface Session {
    user: {
      id: string;
      companyId: string;
      role: Role;
      name: string;
      email: string;
    };
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    companyId: string;
    role: Role;
  }
}
