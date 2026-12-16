import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { roleHome } from "@/lib/roles";

export default async function HomePage() {
  const user = await requireUser();
  redirect(roleHome(user.role));
}
