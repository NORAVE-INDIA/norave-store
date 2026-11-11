import Link from "next/link";

import type { Site } from "@/lib/api/site";

export function AnnouncementBar({ announcement }: { announcement: NonNullable<Site["announcement"]> }) {
  const text = (
    <span className="tracking-label block text-[0.65rem] leading-relaxed text-balance uppercase sm:text-[0.7rem]">{announcement.text}</span>
  );
  return (
    <div className="bg-badge text-background">
      <div className="container-page flex min-h-9 items-center justify-center py-2 text-center">
        {announcement.href ? (
          <Link href={announcement.href} className="min-w-0 underline-offset-4 hover:underline">
            {text}
          </Link>
        ) : (
          text
        )}
      </div>
    </div>
  );
}
