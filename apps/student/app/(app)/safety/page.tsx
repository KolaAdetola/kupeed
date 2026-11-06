import { Ban, EyeOff, Flag, MapPin, Phone, ShieldCheck } from "lucide-react";

export const metadata = { title: "Safety" };

const TIPS = [
  { icon: MapPin, title: "Meet somewhere public", body: "Library foyer, cafeteria, student centre. Busy and well-lit." },
  { icon: ShieldCheck, title: "Tell a friend your plans", body: "Share where you'll be and when you'll check in." },
  { icon: EyeOff, title: "Hide from specific people", body: "Exes, course reps, anyone. They're never told." },
  { icon: Ban, title: "Block anytime", body: "From any chat or profile. They can't find you again." },
  { icon: Flag, title: "Report, and we act", body: "A real person reviews every report, usually within 24 hours." },
];

// Calm, indigo, no jokes: safety screens follow the serious voice.
export default function SafetyPage() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-indigo text-cream">
          <ShieldCheck aria-hidden className="size-6" />
        </span>
        <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">Safety centre</h1>
      </div>

      <ul className="flex flex-col gap-3">
        {TIPS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex gap-3 rounded-3xl bg-card p-4 shadow-soft">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-lilac text-indigo">
              <Icon aria-hidden className="size-5" />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="font-bold">{title}</span>
              <span className="text-sm text-muted">{body}</span>
            </span>
          </li>
        ))}
      </ul>

      <div className="flex gap-3 rounded-3xl bg-coral-tint p-4 text-ink-fixed">
        <Phone aria-hidden className="mt-0.5 size-5 shrink-0 text-coral-deep" />
        <p className="text-sm font-semibold">
          In danger right now? Call campus security on [security number] or emergency services.
        </p>
      </div>
    </div>
  );
}
