import { redirect } from "next/navigation";

// proxy.ts sends visitors to /welcome or /today; this is just a fallback.
export default function Home() {
  redirect("/today");
}
