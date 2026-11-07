import { RpcError, copy } from "@campus/shared";

/** Calm wording for whatever the database refused with. */
export function gameError(e: unknown): string {
  const errors = copy.games.errors;
  if (e instanceof RpcError) {
    if (e.code === "P0002") return errors.ended;
    const hint = e.hint as keyof typeof errors | undefined;
    if (hint && hint in errors) return errors[hint];
  }
  return errors.failed;
}

/** Where "Talk about the 8am thing" leaves a suggested opener for the chat box. It's only a suggestion: nothing is sent. */
export const draftKey = (matchId: string) => `kupeed:chat-draft:${matchId}`;

export function leaveDraft(matchId: string, text: string) {
  try {
    sessionStorage.setItem(draftKey(matchId), text);
  } catch {
    /* private window: the topic just isn't suggested */
  }
}

export function takeDraft(matchId: string): string | null {
  try {
    const v = sessionStorage.getItem(draftKey(matchId));
    if (v) sessionStorage.removeItem(draftKey(matchId));
    return v;
  } catch {
    return null;
  }
}
