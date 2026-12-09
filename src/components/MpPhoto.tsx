"use client";

import { useState } from "react";
import Image from "next/image";
import { isAllowedPhotoUrl } from "@/lib/photo-hosts";

/**
 * Official photo, only when the database allows it (the global switch and the MP's
 * permission; mps_public returns null otherwise). Without one, or if the URL isn't from
 * parliament.nz or fails to load, initials on grey.
 */
export function MpPhoto({ name, url, size }: { name: string; url: string | null; size: number }) {
  const [failed, setFailed] = useState(false);
  const height = Math.round(size * 1.25);
  if (isAllowedPhotoUrl(url) && !failed) {
    return (
      <Image
        src={url}
        alt=""
        width={size}
        height={height}
        onError={() => setFailed(true)}
        className="shrink-0 rounded-sm bg-[#F4F5F7] object-cover"
      />
    );
  }
  const words = name.split(/\s+/).filter(Boolean);
  const initials = [words[0]?.[0], words.length > 1 ? words.at(-1)?.[0] : undefined]
    .filter(Boolean)
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-sm bg-[#E6E8EB] font-semibold text-[#4A525C]"
      style={{ width: size, height, fontSize: size * 0.32 }}
    >
      {initials}
    </span>
  );
}
