"use client";

import { createTheme } from "@mui/material/styles";

// A calm, official look: neutral greys, one accent, plain type, square-ish corners, no
// shadows. Light only for now; the full design pass comes later.
const accent = "#1D4F73"; // 8.9:1 on white
const ink = "#1B1F24";
const muted = "#4A525C"; // 7.9:1 on white
const line = "#D5D9DE";
const panel = "#F4F5F7";

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: "class" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: accent, contrastText: "#FFFFFF" },
        text: { primary: ink, secondary: muted },
        divider: line,
        background: { default: "#FFFFFF", paper: "#FFFFFF" },
      },
    },
  },
  typography: {
    fontFamily: "var(--font-inter), system-ui, sans-serif",
    h1: { fontSize: "2rem", fontWeight: 600, lineHeight: 1.25, letterSpacing: "-0.01em" },
    h2: { fontSize: "1.375rem", fontWeight: 600, lineHeight: 1.3 },
    h3: { fontSize: "1.125rem", fontWeight: 600, lineHeight: 1.35 },
    body1: { fontSize: "1rem", lineHeight: 1.6 },
    body2: { fontSize: "0.9375rem", lineHeight: 1.55 },
    button: { textTransform: "none", fontWeight: 600 },
  },
  shape: { borderRadius: 4 },
  components: {
    MuiPaper: { defaultProps: { elevation: 0 } },
    MuiButton: { defaultProps: { disableElevation: true } },
    MuiLink: {
      defaultProps: { underline: "always" },
      styleOverrides: { root: { textUnderlineOffset: "0.15em" } },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: line, padding: "10px 12px" },
        head: { fontWeight: 600, color: ink, backgroundColor: panel },
      },
    },
  },
});
