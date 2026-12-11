/** The site's colours for the logo. "You" and the icon use the same purple as the disclosure icon. */
export const LOGO_PURPLE = "#5B3A84";

const BUBBLE =
  "M14 15 H50 a4 4 0 0 1 4 4 V41 a4 4 0 0 1 -4 4 H30 L20 53 V45 H14 a4 4 0 0 1 -4 -4 V19 a4 4 0 0 1 4 -4 Z";
const DOLLAR =
  "M8.4765625 2.748046875H10.1171875V0.2734375C14.57421875 0.02734375 17.171875 -2.296875 17.171875 -5.796875C17.171875 -9.21484375 14.51953125 -10.96484375 11.087890625 -11.7578125L10.1171875 -11.990234375V-17.08984375C11.73046875 -16.87109375 12.728515625 -15.982421875 12.865234375 -14.560546875H16.8984375C16.830078125 -17.9375 14.205078125 -20.357421875 10.1171875 -20.6171875V-23.119140625H8.4765625V-20.6171875C4.51171875 -20.302734375 1.708984375 -17.9375 1.708984375 -14.505859375C1.708984375 -11.5390625 3.7734375 -9.802734375 7.21875 -8.96875L8.4765625 -8.654296875V-3.267578125C6.64453125 -3.486328125 5.345703125 -4.498046875 5.22265625 -6.31640625H1.162109375C1.271484375 -2.2421875 4.060546875 0.02734375 8.4765625 0.2734375ZM10.1171875 -3.28125V-8.23046875C11.935546875 -7.724609375 12.974609375 -7.08203125 12.974609375 -5.82421875C12.974609375 -4.484375 11.8671875 -3.513671875 10.1171875 -3.28125ZM8.4765625 -12.4140625C7.08203125 -12.837890625 5.98828125 -13.494140625 5.98828125 -14.779296875C5.98828125 -15.94140625 6.876953125 -16.84375 8.4765625 -17.076171875Z";

/**
 * The square icon: a speech bubble with a dollar sign, for the spending and the MP's own
 * explanation of it. The same drawing as src/app/icon.svg and public/brand/paid-by-you-icon.svg.
 */
export function LogoIcon({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <rect width="64" height="64" rx="14" fill={LOGO_PURPLE} />
      <path d={BUBBLE} fill="#FFFFFF" />
      <path d={DOLLAR} fill={LOGO_PURPLE} transform="translate(22.83 40.19)" />
    </svg>
  );
}

/** The wordmark as live text in the site font, so it stays sharp and reads as text. */
export function LogoWordmark() {
  return (
    <>
      Paid By <span style={{ color: LOGO_PURPLE }}>You</span>
    </>
  );
}
