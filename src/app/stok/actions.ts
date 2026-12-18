"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { changeStock } from "@/lib/inventory";

export async function saveStock(form: FormData) {
  const user = await requireRole("admin");
  const result = await changeStock(user, form);
  revalidatePath("/stok");
  if ("message" in result) {
    revalidatePath("/stok/riwayat");
    if (form.has("unitPrice")) revalidatePath("/pesanan/[id]", "page");
  }
  return result;
}
