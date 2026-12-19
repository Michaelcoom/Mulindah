"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import type { SizeService } from "@/lib/photo";
import { savePhotoSize } from "@/lib/photo-sizes";

export async function updateSize(service: SizeService, id: number | null, form: FormData) {
  await requireRole("admin");
  const result = await savePhotoSize(service, id, form);
  if ("message" in result) {
    revalidatePath("/admin/ukuran-foto");
    revalidatePath("/pesanan/baru");
    revalidatePath("/pesanan/[id]", "page");
    revalidatePath("/pesanan/[id]/edit", "page");
    revalidatePath("/admin/pesanan/[id]", "page");
  }
  return result;
}
