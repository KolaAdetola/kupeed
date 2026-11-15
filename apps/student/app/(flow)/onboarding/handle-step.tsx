"use client";

import { copy, type MyProfile } from "@campus/shared";
import { HandleField, type HandleState } from "@/components/handle/handle-field";
import { StepHeading, Toggle } from "./fields";

const c = copy.handle;

/** The last setup step: choose a handle, and say whether people may find you by it (asked here, as agreed, not buried in settings). */
export function HandleStep({
  draft,
  savedHandle,
  findable,
  onChange,
  onFindable,
  onState,
}: {
  draft: MyProfile;
  /** The handle already saved, if they came back to this step. */
  savedHandle: string | null;
  findable: boolean;
  onChange: (handle: string) => void;
  onFindable: (v: boolean) => void;
  onState: (s: HandleState) => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <StepHeading title={c.stepTitle} body={c.stepBody} />
      <HandleField value={draft.handle ?? ""} onChange={onChange} onState={onState} firstName={draft.firstName} current={savedHandle} />
      <Toggle label={c.findable.title} note={c.findable.hint} checked={findable} onChange={onFindable} />
    </div>
  );
}
