import Link from "next/link";
import { copy } from "@/copy";
import { deployment, explorer } from "@/lib/aevum";
import { GITHUB_URL } from "@/lib/links";
import { LogoMark } from "./logo";

const f = copy.footer;

export function SiteFooter() {
  const groups = [
    {
      title: f.product,
      links: [
        { href: "/#how", label: f.links.how },
        { href: "/proof", label: f.links.proof },
        { href: "/agent", label: f.links.agent },
        { href: "/proof#live", label: f.links.run },
      ],
    },
    {
      title: f.build,
      links: [
        { href: GITHUB_URL, label: f.links.github, external: true },
        { href: deployment.core ? explorer.address(deployment.core.address) : "https://explorer-test.qday.info", label: f.links.explorer, external: true },
        { href: `${GITHUB_URL}/blob/main/docs/architecture.md`, label: f.links.architecture, external: true },
        { href: `${GITHUB_URL}/blob/main/SECURITY.md`, label: f.links.security, external: true },
      ],
    },
  ];

  return (
    <footer className="mt-20 border-t border-edge bg-void">
      <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-10 px-5 py-14 md:px-8 lg:grid-cols-[2fr_1fr_1fr]">
        <div className="col-span-2 max-w-sm lg:col-span-1">
          <p className="heading flex items-center gap-3 text-[28px]">
            <LogoMark size={32} />
            {copy.brand.name}
          </p>
          <p className="body mt-4 text-[15px] leading-relaxed">{copy.brand.description}</p>
        </div>
        {groups.map((group) => (
          <div key={group.title}>
            <h2 className="label">{group.title}</h2>
            <ul className="mt-4 space-y-3 text-[15px]">
              {group.links.map((link) => (
                <li key={link.label}>
                  {"external" in link ? (
                    <a href={link.href} target="_blank" rel="noreferrer" className="nav-link inline-flex min-h-6 items-center gap-1 text-ash transition-colors hover:text-quartz">
                      {link.label}
                      <span aria-hidden>↗</span>
                      <span className="sr-only">{f.external}</span>
                    </a>
                  ) : (
                    <Link href={link.href} className="nav-link inline-flex min-h-6 items-center text-ash transition-colors hover:text-quartz">
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-inkline">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3 px-5 py-6 text-[14px] md:flex-row md:items-center md:justify-between md:px-8">
          <p className="muted">
            {f.scope} {copy.brand.testnet}
          </p>
          <a href="#main" className="link muted">
            {f.top}
          </a>
        </div>
      </div>
    </footer>
  );
}
