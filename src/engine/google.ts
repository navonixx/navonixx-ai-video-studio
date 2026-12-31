import { GoogleAuth } from "google-auth-library";

let auth: GoogleAuth | undefined;
/** Signed in as the service account on Google Cloud, or as you on your own computer. No key files. */
export async function googleToken(): Promise<string> {
  auth ??= new GoogleAuth({ scopes: "https://www.googleapis.com/auth/cloud-platform" });
  const token = await auth.getAccessToken();
  if (!token) throw new Error("Google Cloud isn't signed in");
  return token;
}
/** A person's login must name the project that pays; a service account already belongs to one. */
export const payer = (): Record<string, string> => (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB || !process.env.GOOGLE_CLOUD_PROJECT ? {} : { "x-goog-user-project": process.env.GOOGLE_CLOUD_PROJECT });
