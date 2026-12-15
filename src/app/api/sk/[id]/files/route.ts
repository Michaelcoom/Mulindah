import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { FileRequestError, storeJobFile } from "@/lib/production-files";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sesi habis. Masuk lagi untuk mengunggah file." }, { status: 401 });
  if (user.role !== "designer" && user.role !== "admin") {
    return Response.json({ error: "Anda tidak memiliki akses untuk mengunggah file." }, { status: 403 });
  }
  const origin = request.headers.get("origin");
  const protocol = new URL(request.url).protocol;
  if (origin && origin !== `${protocol}//${request.headers.get("host")}`) {
    return Response.json({ error: "Asal permintaan tidak valid." }, { status: 403 });
  }
  const { id } = await params;
  try {
    const fileId = await storeJobFile(request, id, user.id);
    revalidatePath("/dashboard/cetak");
    revalidatePath("/pesanan/[id]", "page");
    return Response.json({ id: fileId });
  } catch (error) {
    if (error instanceof FileRequestError) return Response.json({ error: error.message }, { status: error.status });
    if (request.signal.aborted) return Response.json({ error: "Unggahan terputus. Coba lagi." }, { status: 400 });
    console.error("Failed to save upload:", error);
    return Response.json({ error: "File gagal disimpan di server. Coba unggah lagi." }, { status: 500 });
  }
}
