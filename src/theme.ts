"use client";

import { createTheme } from "@mui/material/styles";

// One theme for the whole site. Colours are placeholders until the design pass.
export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: { light: true, dark: true },
  typography: {
    fontFamily: "var(--font-inter), system-ui, sans-serif",
  },
  shape: { borderRadius: 8 },
});
