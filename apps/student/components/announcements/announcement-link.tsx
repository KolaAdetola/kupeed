import Link from "next/link";
import { copy, isInternalLink } from "@campus/shared";

/** The optional button on an announcement: a page in the app, or an https:// link that opens in a new tab. */
export function AnnouncementLink({ url, label, className }: { url: string; label: string; className?: string }) {
  if (isInternalLink(url)) {
    return (
      <Link href={url} className={className}>
        {label}
      </Link>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={className}>
      {label}
      <span className="sr-only"> {copy.announcements.opensNewTab}</span>
    </a>
  );
}
