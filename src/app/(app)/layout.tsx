import { Shell } from "../../components/shell.tsx";
import { who } from "../../lib/auth.ts";
import { me } from "../../lib/me.ts";

export const dynamic = "force-dynamic";
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  return <Shell first={await me(await who())}>{children}</Shell>;
}
