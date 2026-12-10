/**
 * Links to the page's sections. A sticky column on wide screens; a row of links under the
 * MP's name on narrow ones.
 */
export function OnThisPage({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav aria-label="On this page" className="lg:sticky lg:top-6">
      <p className="mb-2 hidden text-[0.8125rem] font-semibold tracking-wide text-[#4A525C] uppercase lg:block">
        On this page
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0 lg:flex-col lg:gap-0 lg:border-l-2 lg:border-[#D5D9DE]">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              className="flex min-h-11 items-center rounded border border-[#D5D9DE] px-3 text-[0.9375rem] text-[#1D4F73] no-underline hover:underline lg:-ml-0.5 lg:min-h-0 lg:rounded-none lg:border-0 lg:border-l-2 lg:border-transparent lg:py-2 lg:pl-3.5 lg:text-[#4A525C] lg:hover:border-[#1D4F73] lg:hover:text-[#1B1F24]"
            >
              {i.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
