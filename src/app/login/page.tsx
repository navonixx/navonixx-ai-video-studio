import { redirect } from "next/navigation";
import { LoginForm } from "../../components/login-form.tsx";
import { isSignedIn } from "../../lib/auth.ts";

export const dynamic = "force-dynamic";
export default async function Login() {
  if (await isSignedIn()) redirect("/");
  return <LoginForm />;
}
