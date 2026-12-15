"use server";

import { revalidatePath } from "next/cache";
import type { AdminResult } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { correctOrder } from "@/lib/order-corrections";
import { OrderInputError } from "@/lib/orders";

export async function saveCorrection(orderId: number, form: FormData): Promise<AdminResult> {
  const user = await requireRole("admin");
  let result: Awaited<ReturnType<typeof correctOrder>>;
  try {
    result = await correctOrder(user.id, orderId, form);
  } catch (error) {
    if (error instanceof OrderInputError) return { error: error.message };
    throw error;
  }
  if (!result.changed && result.filesRemoved) return { message: "Data pesanan sudah sesuai." };

  revalidatePath(`/admin/pesanan/${orderId}`);
  revalidatePath("/admin/riwayat");
  revalidatePath(`/pesanan/${orderId}`);
  revalidatePath("/pesanan");
  revalidatePath("/rekap");
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath("/nota/[id]/cetak", "page");
  revalidatePath("/sk/[id]/cetak", "page");
  return { message: result.filesRemoved ? "Koreksi pesanan disimpan." :
    "Koreksi pesanan disimpan. Penghapusan file belum selesai. Simpan lagi untuk mencoba ulang." };
}
