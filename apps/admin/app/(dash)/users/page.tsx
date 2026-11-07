import { Suspense } from "react";
import { UsersView } from "./users-view";

export const metadata = { title: "Users" };

export default function UsersPage() {
  // UsersView reads ?q= from the URL, which needs a Suspense boundary under Cache Components.
  return (
    <Suspense>
      <UsersView />
    </Suspense>
  );
}
