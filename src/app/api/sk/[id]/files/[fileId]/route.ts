import { getCurrentUser } from "@/lib/auth";
import { FileRequestError, streamJobFile } from "@/lib/production-files";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Masuk untuk mengunduh file.", { status: 401 });
  if (user.role === "kasir") return new Response("Anda tidak memiliki akses ke file ini.", { status: 403 });

  const { id, fileId } = await params;
  const number = Number(fileId);
  if (!/^\d+$/.test(fileId) || !Number.isSafeInteger(number) || number < 1) {
    return new Response("File tidak ditemukan.", { status: 404 });
  }
  try {
    return await streamJobFile(id, number);
  } catch (error) {
    if (error instanceof FileRequestError) return new Response(error.message, { status: error.status });
    console.error("Failed to read upload:", error);
    return new Response("File gagal dibuka di server.", { status: 500 });
  }
}
