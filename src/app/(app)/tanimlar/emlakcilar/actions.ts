"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireFinans } from "@/lib/guards";
import { agentSchema, type AgentFormValues } from "./schema";

export async function createAgent(input: AgentFormValues) {
  try {
    const user = await requireFinans();
    const parsed = agentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const agent = await prisma.agent.create({
      data: {
        companyId: user.companyId,
        name: parsed.data.name,
        firmName: parsed.data.firmName || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
      },
    });
    revalidatePath("/tanimlar/emlakcilar");
    return {
      success: true as const,
      agent: {
        id: agent.id,
        name: agent.name,
        firmName: agent.firmName,
      },
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function updateAgent(id: string, input: AgentFormValues) {
  try {
    const user = await requireFinans();
    const parsed = agentSchema.safeParse(input);
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Geçersiz form verisi." };
    }

    const existing = await prisma.agent.findUnique({ where: { id } });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Emlakçı bulunamadı." };
    }

    await prisma.agent.update({
      where: { id },
      data: {
        name: parsed.data.name,
        firmName: parsed.data.firmName || null,
        phone: parsed.data.phone || null,
        email: parsed.data.email || null,
      },
    });
    revalidatePath("/tanimlar/emlakcilar");
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}

export async function deleteAgent(id: string) {
  try {
    const user = await requireFinans();
    const existing = await prisma.agent.findUnique({
      where: { id },
      include: { _count: { select: { sales: true, commissionPayments: true } } },
    });
    if (!existing || existing.companyId !== user.companyId) {
      return { error: "Emlakçı bulunamadı." };
    }
    if (existing._count.sales > 0) {
      return {
        error: "Bu emlakçıya ait satış kayıtları olduğu için silinemez.",
      };
    }

    await prisma.agent.delete({ where: { id } });
    revalidatePath("/tanimlar/emlakcilar");
    return { success: true as const };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Beklenmeyen bir hata oluştu." };
  }
}
