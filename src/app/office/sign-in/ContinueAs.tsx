import Button from "@mui/material/Button";
import { signOut } from "@/app/office/actions";
import { LinkButton } from "@/components/LinkButton";

export type SignedInAccount = { name: string | null; email: string; offices: string[] };

/**
 * Shown on the sign-in page to someone who is already signed in: carry on in one tap, or
 * sign out and sign in with another address. Signing out keeps where they were going.
 */
export function ContinueAs({ account, next }: { account: SignedInAccount; next: string }) {
  const who = account.name ?? account.email;
  const details = [account.name ? account.email : null, ...account.offices].filter(Boolean);
  return (
    <section
      aria-labelledby="signed-in-heading"
      className="rounded-lg border border-[#8E79B0] bg-[#F5F1FA] p-5"
    >
      <p id="signed-in-heading" className="mt-0 mb-1 text-[0.9375rem] text-[#4A525C]">
        You&apos;re already signed in as
      </p>
      <p className="m-0 text-lg font-semibold break-words text-[#1F2328]">{who}</p>
      <p className="mt-0.5 mb-5 text-[0.9375rem] break-words text-[#4A525C]">
        {details.length ? details.join(" · ") : "This address isn't set up to answer for an MP."}
      </p>
      <LinkButton href={next} variant="contained" size="large" fullWidth className="min-h-11">
        Continue as {who}
      </LinkButton>
      <form action={signOut} className="mt-3">
        <input type="hidden" name="next" value={next} />
        <Button type="submit" variant="outlined" fullWidth className="min-h-11 bg-white">
          Use a different account
        </Button>
      </form>
    </section>
  );
}
