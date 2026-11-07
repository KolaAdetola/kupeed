import { RpcError, copy } from "@campus/shared";

/** Calm wording for whatever the database refused with. */
export function coupleError(e: unknown): string {
  const errors = copy.couples.errors;
  if (e instanceof RpcError) {
    if (e.code === "P0002") return errors.ended;
    const hint = e.hint as keyof typeof errors | undefined;
    if (hint && hint in errors) return errors[hint];
  }
  return errors.failed;
}

/** Today's date as YYYY-MM-DD in the browser's own time, for a memory's date. */
export function todayInput(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
