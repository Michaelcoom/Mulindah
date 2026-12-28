import Link from "next/link";
import { notFound } from "next/navigation";
import { WorkspaceHeader } from "@/components/workspace-header";
import { requireRole } from "@/lib/auth";
import { withPriceLists } from "@/lib/price-list";
import { canReviseJob } from "@/lib/order-corrections";
import { readNonnegativeInteger, readOrder, readOrderProducts } from "@/lib/orders";
import { EditJobForm } from "./edit-job-form";

export default async function EditJobPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ sk?: string }>;
}) {
  const user = await requireRole("designer", "photographer");
  const orderId = readNonnegativeInteger((await params).id);
  const { sk } = await searchParams;
  if (!orderId || !sk) notFound();
  const [result, products] = await Promise.all([readOrder(orderId), readOrderProducts(user.role, true).then(withPriceLists)]);
  const job = result?.jobs.find((item) => item.id === sk);
  if (!result || !job || !canReviseJob(user, result.order.createdBy, job)) notFound();
  return (
    <>
      <WorkspaceHeader user={user} page="orders" />
      <main className="page-wrap max-w-4xl">
        <Link href={`/pesanan/${orderId}`} className="text-sm font-semibold text-accent hover:underline">Kembali ke pesanan</Link>
        <h1 className="my-5 text-2xl font-bold">Edit {job.sheetId}</h1>
        <EditJobForm job={job} order={result.order} products={products}
          customerLocked={result.jobs.some((item) => !canReviseJob(user, result.order.createdBy, item))} />
      </main>
    </>
  );
}
