"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ repoUrl }: { repoUrl: string }) {
  const path = usePathname();
  const here = (href: string) => (path === href ? "page" : undefined);
  return (
    <>
      <Link href="/try" aria-current={here("/try")}>
        Try it
      </Link>
      <Link href="/proof" aria-current={here("/proof")}>
        Evidence
      </Link>
      <a href={repoUrl} target="_blank" rel="noreferrer" className="hide-sm">
        Code
      </a>
    </>
  );
}
