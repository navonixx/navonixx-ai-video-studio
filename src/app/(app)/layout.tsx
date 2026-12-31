import { redirect } from "next/navigation";
import { Shell } from "../../components/shell.tsx";
import { isSignedIn } from "../../lib/auth.ts";

export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!(await isSignedIn())) redirect("/login");
  return <Shell>{children}</Shell>;
}
