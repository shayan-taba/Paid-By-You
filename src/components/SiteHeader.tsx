import { DisclosureIcon } from "@/components/disclosure/DisclosureIcon";
import { AppLink } from "@/components/AppLink";
import { NavMenu } from "@/components/NavMenu";
import { LogoIcon, LogoWordmark } from "@/components/Logo";

const HOW_IT_WORKS = [
  ["/about", "Overview"],
  ["/method", "Method"],
  ["/corrections", "Corrections"],
  ["/data", "Download data"],
] as const;

export function SiteHeader() {
  return (
    <header className="border-b border-[#D5D9DE] bg-white">
      <div className="mx-auto flex max-w-5xl flex-wrap items-baseline justify-between gap-x-8 gap-y-2 px-4 py-4">
        <AppLink
          href="/"
          underline="none"
          color="text.primary"
          className="inline-flex items-center gap-2 self-center text-lg font-semibold tracking-tight"
        >
          <LogoIcon size={28} />
          <span>
            <LogoWordmark />
          </span>
        </AppLink>
        <nav aria-label="Main">
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[0.9375rem]">
            <li>
              <AppLink href="/mps" underline="hover" color="text.primary">
                MPs
              </AppLink>
            </li>
            <li>
              <AppLink
                href="/responses"
                underline="hover"
                color="text.primary"
                className="inline-flex items-center gap-1.5"
              >
                <DisclosureIcon size={18} className="text-[#5B3A84]" />
                Who answered
              </AppLink>
            </li>
            <li>
              <AppLink href="/compare" underline="hover" color="text.primary">
                Compare
              </AppLink>
            </li>
            <NavMenu label="How it works" href="/about" items={HOW_IT_WORKS} />
          </ul>
        </nav>
      </div>
    </header>
  );
}
