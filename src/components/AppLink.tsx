"use client";

import NextLink from "next/link";
import Link, { type LinkProps } from "@mui/material/Link";
import { ExternalLink, isExternal } from "@/components/ExternalLink";

/** MUI link styling with Next.js navigation. Links to other sites open in a new tab. */
export function AppLink(props: LinkProps & { href: string }) {
  if (isExternal(props.href)) return <ExternalLink {...props} />;
  return <Link component={NextLink} {...props} />;
}
