import type { Metadata } from "next";
import { Logo } from "@/components/logo";
import { TokenAction } from "@/components/token-action";

export const metadata: Metadata = { title: "Confirm your spot", robots: { index: false, follow: false } };

export default function ConfirmPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-5 py-10">
      <Logo />
      <TokenAction action="confirm" />
    </main>
  );
}
