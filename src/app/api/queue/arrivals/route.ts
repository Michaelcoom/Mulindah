import { getCurrentUser } from "@/lib/auth";
import { readQueueArrivals } from "@/lib/dashboard";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Sesi habis." }, { status: 401, headers });
  if (user.role !== "cetak" && user.role !== "designer" && user.role !== "kasir") return Response.json({ error: "Akses ditolak." }, { status: 403, headers });

  const after = new URL(request.url).searchParams.get("after");
  const cursor = Number(after);
  if (!after || !/^\d+$/.test(after) || !Number.isSafeInteger(cursor)) {
    return Response.json({ error: "Posisi riwayat tidak valid." }, { status: 400, headers });
  }

  return Response.json(await readQueueArrivals(user.role, user.username, cursor), { headers });
}
