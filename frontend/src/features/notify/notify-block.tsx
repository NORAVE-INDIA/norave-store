import { Markdown } from "@/components/shared/markdown";
import type { NotifyWords } from "@/lib/notify-defaults";

import type { ListRef } from "./join";
import { NotifyJoin } from "./notify-join";

/** The words of a sold out size's join, its line already drawn from Markdown, for the purchase block (G3). */
export type SizeWait = { button: string; done: string; line: React.ReactNode };
export function sizeWait(words: NotifyWords): SizeWait {
  return { button: words.size_button, done: words.size_done, line: <Markdown text={words.size_line} /> };
}

/**
 * The Notify me join for a product or a collection. The line on how the details are used is Markdown from Mission
 * Control, so it is drawn here on the server, through the one shared Markdown component, and handed to the form.
 */
export function NotifyBlock({ list, words }: { list: ListRef; words: NotifyWords }) {
  return (
    <NotifyJoin list={list} button={words.button} done={words.done}>
      <Markdown text={words.line} />
    </NotifyJoin>
  );
}
