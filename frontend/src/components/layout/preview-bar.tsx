import { V2_LABEL } from "@/components/shared/solid-button";
import { ButtonIcon } from "@/components/shared/button-icon";

/** The editor address the bar links back to, or null. Only a plain https address is ever offered. */
export function editorLinks(back: string | null | undefined): { back: string; publish: string } | null {
  if (!back || !back.startsWith("https://") || /[\s\\]/.test(back)) return null;
  try {
    const url = new URL(back);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const publish = new URL(url);
    publish.searchParams.set("publish", "1");
    return { back: url.toString(), publish: publish.toString() };
  } catch {
    return null;
  }
}

// Design 5's semibold label once the draft wears the new look (the v2 classes switch on with the new frame below).
const WORDS = `tracking-label text-[0.65rem] uppercase sm:text-[0.7rem] ${V2_LABEL}`;
const LINK = `${WORDS} inline-flex min-h-11 items-center gap-1.5 px-3 underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none`;

/**
 * The strip above a draft preview. It says plainly that the page is not public, and sends the owner back to the
 * editor, or straight to Publish there when there is a draft. Without a usable back address it only says the words.
 */
export function PreviewBar({ back, published = false }: { back?: string | null; published?: boolean }) {
  const links = editorLinks(back);
  return (
    <div role="region" aria-label="Preview" className="bg-badge text-background">
      <div className="container-page flex min-h-11 flex-wrap items-center justify-center gap-x-4 py-1 text-center">
        <p className={WORDS}>Preview. Only you see this page.</p>
        {links ? (
          <nav aria-label="Preview actions" className="flex items-center">
            {published ? null : (
              <a href={links.publish} rel="noreferrer" className={LINK}>
                <ButtonIcon label="Publish" />
                Publish
              </a>
            )}
            <a href={links.back} rel="noreferrer" className={LINK}>
              <ButtonIcon label="Back to editor" />
              Back to editor
            </a>
          </nav>
        ) : null}
      </div>
    </div>
  );
}
