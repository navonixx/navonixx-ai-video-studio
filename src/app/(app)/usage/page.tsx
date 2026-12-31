import { redirect } from "next/navigation";
import { UsagePage } from "../../../components/usage.tsx";
import { who } from "../../../lib/auth.ts";

export default async function Page() {
  if ((await who())?.kind !== "owner") redirect("/login");
  return <UsagePage />;
}
