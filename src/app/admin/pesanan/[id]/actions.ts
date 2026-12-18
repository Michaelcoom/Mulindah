"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AdminResult } from "@/components/admin-form";
import { requireRole } from "@/lib/auth";
import { correctOrder } from "@/lib/order-corrections";
import { OrderInputError } from "@/lib/orders";
import { deleteOrderRecords } from "@/lib/order-deletion";
import { removeDeletedOrderFiles } from "@/lib/production-files";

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

  refreshOrder(orderId);
  return { message: result.filesRemoved ? "Koreksi pesanan disimpan." :
    "Koreksi pesanan disimpan. Penghapusan file belum selesai. Simpan lagi untuk mencoba ulang." };
}

function refreshOrder(orderId: number) {
  revalidatePath(`/admin/pesanan/${orderId}`);
  revalidatePath("/admin/riwayat");
  revalidatePath(`/pesanan/${orderId}`);
  revalidatePath("/pesanan");
  revalidatePath("/rekap");
  revalidatePath("/dashboard/[role]", "page");
  revalidatePath("/nota/[id]/cetak", "page");
  revalidatePath("/sk/[id]/cetak", "page");
  revalidatePath("/scan");
  revalidatePath("/stok");
  revalidatePath("/stok/riwayat");
}

export async function deleteOrder(orderId: number, version: string, _state: string, form: FormData) {
  const admin = await requireRole("admin");
  if (!Number.isSafeInteger(orderId) || orderId < 1 || form.get("confirm") !== String(orderId)) {
    return "Konfirmasi penghapusan pesanan terlebih dahulu.";
  }
  try {
    await deleteOrderRecords(orderId, version, admin.id);
  } catch (error) {
    if (error instanceof OrderInputError) return error.message;
    console.error("Could not delete order:", error);
    return "Pesanan gagal dihapus. Muat ulang halaman dan coba lagi.";
  }
  await removeDeletedOrderFiles(orderId).catch((error) => console.error("Order cleanup failed:", error));
  refreshOrder(orderId);
  redirect(`/pesanan?dihapus=${orderId}`);
}

export async function retryFileRemoval(orderId: number) {
  await requireRole("admin");
  if (!Number.isSafeInteger(orderId) || orderId < 1) return;
  await removeDeletedOrderFiles(orderId);
  revalidatePath("/pesanan");
}
