import { Suspense } from "react";
import { EditProfile } from "./edit-profile";

export const metadata = { title: "Edit profile" };

export default function EditProfilePage() {
  // EditProfile reads ?section= from the URL, which needs a Suspense boundary under Cache Components.
  return (
    <Suspense>
      <EditProfile />
    </Suspense>
  );
}
