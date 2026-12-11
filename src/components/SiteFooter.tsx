import { ExternalLink } from "@/components/ExternalLink";
import { AppLink } from "@/components/AppLink";
import { sourceCodeUrl } from "@/lib/source-url";

export function SiteFooter() {
  const source = sourceCodeUrl();
  return (
    <footer className="mt-16 border-t border-[#D5D9DE] bg-[#F4F5F7]">
      <div className="mx-auto max-w-5xl space-y-2 px-4 py-8 text-sm text-[#4A525C]">
        <p>
          Expense figures are from the Parliamentary Service&apos;s quarterly{" "}
          <ExternalLink href="https://www.parliament.nz/en/mps-and-electorates/mps-expenses/">
            members&apos; expenses disclosures
          </ExternalLink>{" "}
          and the Department of Internal Affairs&apos;{" "}
          <ExternalLink href="https://www.dia.govt.nz/Ministers-expense-releases">
            ministerial expenses releases
          </ExternalLink>
          , shown as published. Member records use the Parliamentary Service Member Terms data,
          licensed CC BY 4.0.
        </p>
        <p>
          Independent and not affiliated with Parliament or any party.{" "}
          <AppLink href="/about">How it works and who runs it</AppLink> ·{" "}
          <AppLink href="/method">Method</AppLink> ·{" "}
          <AppLink href="/corrections">Corrections</AppLink> ·{" "}
          <AppLink href="/data">Download the data</AppLink> ·{" "}
          <AppLink href="/office/sign-in">For MP offices</AppLink>
          {source && (
            <>
              {" "}
              · <ExternalLink href={source}>Source code</ExternalLink>
            </>
          )}
        </p>
      </div>
    </footer>
  );
}
