import { AppLink } from "@/components/AppLink";

export function SiteHeader() {
  return (
    <header className="border-b border-[#D5D9DE] bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-4 py-4">
        <AppLink
          href="/"
          underline="none"
          color="text.primary"
          className="text-lg font-semibold tracking-tight"
        >
          Paid By You
        </AppLink>
        <nav aria-label="Main">
          <ul className="flex gap-6 text-[0.9375rem]">
            <li>
              <AppLink href="/mps" underline="hover" color="text.primary">
                MPs
              </AppLink>
            </li>
            <li>
              <AppLink href="/mps/former" underline="hover" color="text.primary">
                Former MPs
              </AppLink>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
}
