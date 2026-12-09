"use client";

import NextLink from "next/link";
import Link, { type LinkProps } from "@mui/material/Link";

/** MUI link styling with Next.js navigation. */
export function AppLink(props: LinkProps & { href: string }) {
  return <Link component={NextLink} {...props} />;
}
