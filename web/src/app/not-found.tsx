import Link from "next/link";
import { copy } from "@/copy";

export default function NotFound() {
  const n = copy.notFound;
  return (
    <div className="mx-auto max-w-[1200px] px-5 py-24 md:px-8 md:py-32">
      <p className="label">404</p>
      <h1 className="display mt-6 max-w-[16ch] text-[44px] md:text-[64px]">{n.title}</h1>
      <p className="body mt-6 max-w-[480px] text-[17px] leading-relaxed">{n.body}</p>
      <Link href="/proof" className="btn btn-ghost mt-10">
        {n.proof}
      </Link>
    </div>
  );
}
