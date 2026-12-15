"use server";

import { revalidatePath } from "next/cache";
import type { AdminResult } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { correctOrder } from "@/lib/order-corrections";
import { OrderInputError } from "@/lib/orders";

export async function saveCorrection(orderId: number, form: FormData): Promise<AdminResult> {
  const user = await requireRole("admin");
  try {
    if (!await correctOrder(user.id, orderId, form)) return { message: "Data pesanan sudah sesuai." };
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }

  revalidatePath(`/admin/pesanan/${orderId}`);
  revalidatePath("/admin/riwayat");
  revalidatePath(`/pesanan/${orderId}`);
  revalidatePath("/pesanan");
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath("/nota/[id]/cetak", "page");
  revalidatePath("/sk/[id]/cetak", "page");
  return { message: "Koreksi pesanan disimpan." };
}
