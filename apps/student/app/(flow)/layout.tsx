import type { ReactNode } from "react";
import { ConsentGate } from "@/components/consent-gate";
import { YearLevelGate } from "@/components/year-level-gate";
import { AccountGate } from "@/components/account-gate";
import { CheckInBanner } from "@/components/meetup/check-in-banner";
import { CoupleProvider } from "@/components/couples/couple-provider";

/** Full-screen steps (verification, onboarding): no tab bar. */
export default function FlowLayout({ children }: { children: ReactNode }) {
  return <main className="mx-auto min-h-dvh max-w-md px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10"><ConsentGate>
        <AccountGate>
        <YearLevelGate flow>
          <CoupleProvider>
            <CheckInBanner />
            {children}
          </CoupleProvider>
        </YearLevelGate>
        </AccountGate>
      </ConsentGate></main>;
}
