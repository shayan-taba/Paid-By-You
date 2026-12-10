"use client";

import NextLink from "next/link";
import Button, { type ButtonProps } from "@mui/material/Button";

/** An MUI button that navigates with Next.js. Client-side, so server pages can use it. */
export function LinkButton(props: ButtonProps & { href: string }) {
  return <Button component={NextLink} {...props} />;
}
