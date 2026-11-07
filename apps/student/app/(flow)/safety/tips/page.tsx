import { Ban, EyeOff, Flag, MapPin, ShieldCheck, Route } from "lucide-react";
import { copy } from "@campus/shared";
import { SafetyHeader } from "../safety-ui";

export const metadata = { title: "Dating safety tips" };

const ICONS = [MapPin, ShieldCheck, Route, EyeOff, Ban, Flag];

export default function TipsPage() {
  const c = copy.safetyCentre.tips;
  return (
    <div className="flex flex-col gap-5">
      <SafetyHeader title={c.title} back="/safety" />
      <ul className="flex flex-col gap-3">
        {c.items.map((tip, i) => {
          const Icon = ICONS[i % ICONS.length];
          return (
            <li key={tip.title} className="flex gap-3 rounded-3xl bg-card p-4 shadow-soft">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lilac text-indigo">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="font-bold">{tip.title}</span>
                <span className="text-sm text-muted">{tip.body}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
