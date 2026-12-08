import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { homeFor } from "@/lib/roles";

export default async function Home() {
  const session = await requireUser();
  redirect(homeFor(session.role));
}
