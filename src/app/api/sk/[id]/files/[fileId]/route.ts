import { getCurrentUser } from "@/lib/auth";
import { FileRequestError, streamJobFile } from "@/lib/production-files";
import { getDatabase } from "@/lib/db";
import { ownsPhotoJob } from "@/lib/production";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Masuk untuk mengunduh file.", { status: 401 });
  if (user.role === "kasir" || user.role === "pickup") return new Response("Anda tidak memiliki akses ke file ini.", { status: 403 });

  const { id, fileId } = await params;
  const number = Number(fileId);
  if (!/^\d+$/.test(fileId) || !Number.isSafeInteger(number) || number < 1) {
    return new Response("File tidak ditemukan.", { status: 404 });
  }
  try {
    if (user.role === "photographer" && !await ownsPhotoJob(await getDatabase(), id, user.id)) {
      return new Response("File tidak ditemukan.", { status: 404 });
    }
    return await streamJobFile(id, number, { preview: new URL(request.url).searchParams.has("preview"), forPrinter: user.role === "cetak" });
  } catch (error) {
    if (error instanceof FileRequestError) return new Response(error.message, { status: error.status });
    console.error("Failed to read upload:", error);
    return new Response("File gagal dibuka di server.", { status: 500 });
  }
}
