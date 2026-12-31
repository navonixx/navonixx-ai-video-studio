import { redirect } from "next/navigation";
import { PeoplePage } from "../../../components/people.tsx";
import { who } from "../../../lib/auth.ts";

export default async function Page() {
  if ((await who())?.kind !== "owner") redirect("/login");
  return <PeoplePage />;
}
