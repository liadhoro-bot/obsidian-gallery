import Link from '@/app/components/navigation-feedback/navigation-link'

// Sits next to ViewCardsLink and matches it.
export default function EditGuideLink({ href, title }: { href: string; title: string }) {
  return <Link prefetch={false} href={href} aria-label={`Edit: ${title}`} title="Edit" className="inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-[7px] border px-3 text-xs font-black">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
    <span>Edit</span>
  </Link>
}
