"use client";

import { useState } from "react";
import Image from "next/image";
import { photoSrc } from "@/lib/photo-hosts";

/**
 * Official photo, only when the database allows it (the global switch and the MP's
 * permission; mps_public returns null otherwise). Without one, or if the URL isn't from
 * parliament.nz or fails to load, initials on grey.
 */
export function MpPhoto({ name, url, size }: { name: string; url: string | null; size: number }) {
  // 0: the size needed, 1: the URL as stored (if Parliament refuses the size), 2: initials.
  const [attempt, setAttempt] = useState(0);
  // Parliament crops each photo to a square around the face, so it's shown square.
  const src = attempt === 0 ? photoSrc(url, size * 4) : attempt === 1 ? photoSrc(url, 0) : null;
  if (src) {
    return (
      <Image
        key={src}
        src={src}
        alt=""
        width={size}
        height={size}
        onError={() => setAttempt((a) => a + 1)}
        className="aspect-square shrink-0 self-start rounded-sm bg-[#F4F5F7] object-cover"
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
      className="inline-flex shrink-0 items-center justify-center self-start rounded-sm bg-[#E6E8EB] font-semibold text-[#4A525C]"
      style={{ width: size, height: size, fontSize: size * 0.32 }}
    >
      {initials}
    </span>
  );
}
