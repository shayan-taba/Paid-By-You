/**
 * The 1200×630 picture shown when a page is shared on social media or in a chat app. One
 * neutral layout for every page: the logo, plain text, the site's address. No photos (those
 * need each MP's permission), no dollar figures and no party colours, so a card can't be read
 * as a claim about an MP or as a party's message.
 */
import { ImageResponse } from "next/og";
import { LOGO_PURPLE } from "@/components/Logo";
import { CANONICAL_HOST, SITE_TAGLINE } from "@/lib/site";
import { SHARE_SIZE } from "@/lib/seo/meta";

export { SHARE_SIZE };
import { WORDMARK_SVG } from "@/lib/seo/wordmark-svg";

export const SHARE_TYPE = "image/png";

const INK = "#1B1F24";
const MUTED = "#4A525C";
const PANEL = "#F4F5F7";
const WORDMARK = `data:image/svg+xml;base64,${Buffer.from(WORDMARK_SVG).toString("base64")}`;

export type ShareCardText = {
  /** A small line above the title, like "Member of Parliament". */
  eyebrow?: string;
  /** The page's subject, like the MP's name. */
  title: string;
  /** One line under the title, like party and seat. */
  subtitle?: string;
};

/** Long names still fit on two lines. */
function titleSize(title: string): number {
  if (title.length <= 22) return 84;
  if (title.length <= 34) return 68;
  return 54;
}

export function shareCard({ eyebrow, title, subtitle }: ShareCardText): ImageResponse {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: "#FFFFFF",
        color: INK,
      }}
    >
      <div style={{ display: "flex", padding: "64px 72px 0" }}>
        {/* The wordmark is 206×40. ImageResponse draws a plain img; next/image can't be used. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={WORDMARK} width={412} height={80} alt="" />
      </div>
      <div style={{ display: "flex", flexDirection: "column", padding: "0 72px" }}>
        {eyebrow && <div style={{ fontSize: 32, color: MUTED, marginBottom: 12 }}>{eyebrow}</div>}
        <div
          style={{
            fontSize: titleSize(title),
            fontWeight: 700,
            lineHeight: 1.1,
            letterSpacing: "-0.02em",
            maxWidth: 1056,
          }}
        >
          {title}
        </div>
        {subtitle && (
          <div style={{ fontSize: 36, color: MUTED, marginTop: 20, maxWidth: 1056 }}>
            {subtitle}
          </div>
        )}
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: PANEL,
          borderTop: `6px solid ${LOGO_PURPLE}`,
          padding: "28px 72px",
          fontSize: 28,
          color: MUTED,
        }}
      >
        <span>{SITE_TAGLINE}</span>
        <span style={{ color: LOGO_PURPLE, fontWeight: 700 }}>{CANONICAL_HOST}</span>
      </div>
    </div>,
    SHARE_SIZE,
  );
}
