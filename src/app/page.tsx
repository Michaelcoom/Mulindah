import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export default async function HomePage() {
  const user = await requireUser();
  redirect(`/dashboard/${user.role}`);
}
