import { redirect } from "next/navigation";
import { LoginForm } from "../../components/login-form.tsx";
import { who } from "../../lib/auth.ts";

export const dynamic = "force-dynamic";
export default async function Login() {
  if ((await who())?.kind === "owner") redirect("/");
  return <LoginForm />;
}
