import type { Role } from "@/generated/prisma/client";

declare module "next-auth" {
  interface User {
    id: string;
    companyId: string;
    role: Role;
    sessionVersion: number;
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
    // Session claims set at login (src/lib/auth.ts). Optional because tokens issued
    // before they existed lack them — always read via validSessionClaims.
    sid?: string;
    authTime?: number;
    sv?: number;
  }
}
