import { Card, CardContent } from "@/components/ui/card";

/** Placeholder for screens scheduled in later build steps. The database RPCs already exist. */
export function ComingSoon({ what, rpcs }: { what: string; rpcs: string[] }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <p className="font-semibold">{what}</p>
        <p className="text-sm text-muted">Ready to wire up. The database already provides:</p>
        <ul className="flex flex-wrap gap-2">
          {rpcs.map((r) => (
            <li key={r} className="rounded-md bg-sunk px-2 py-1 font-mono text-xs">{r}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
