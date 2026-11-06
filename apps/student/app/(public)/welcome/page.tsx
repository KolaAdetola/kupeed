import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { APP_NAME, copy } from "@campus/shared";
import { buttonClass } from "@/components/ui";
import { Character, Heart, Sparkle } from "@/components/illustrations";

export default function WelcomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pt-10 pb-8">
      <div className="flex items-center gap-2">
        <Heart />
        <span className="font-display text-2xl font-bold text-indigo dark:text-ink">{APP_NAME}</span>
      </div>

      <div className="relative flex h-72 items-end justify-center gap-1 overflow-hidden rounded-[36px] bg-coral-tint">
        <Sparkle className="absolute top-6 left-7 size-8 animate-float" />
        <Heart className="absolute top-10 right-10 size-10 animate-float [animation-delay:0.6s]" />
        <Character body="#2EC4A6" skin="#C68B5E" hair="puffs" className="h-52" label="Student smiling" />
        <Character body="#FF6B57" skin="#8D5A3B" className="h-56" label="Student smiling" />
      </div>

      <div className="flex flex-col gap-3">
        <h1 className="font-display text-4xl leading-tight font-bold text-indigo dark:text-ink">
          {copy.welcome.headline}
        </h1>
        <p className="text-base leading-relaxed text-muted">{copy.welcome.body}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mint-tint px-3 py-1.5 text-sm font-bold text-ink-fixed">
          <BadgeCheck aria-hidden className="size-4" /> Verified students
        </span>
        <span className="inline-flex items-center rounded-full bg-sunny-tint px-3 py-1.5 text-sm font-bold text-ink-fixed">
          No endless swiping
        </span>
      </div>

      <div className="mt-auto flex flex-col gap-3">
        <Link href="/sign-in" className={buttonClass("primary")}>
          {copy.welcome.cta}
        </Link>
        <Link href="/sign-in" className={buttonClass("ghost", "h-12")}>
          {copy.welcome.signIn}
        </Link>
      </div>
    </main>
  );
}
