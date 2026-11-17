import { Markdown } from "@/components/shared/markdown";
import type { NotifyWords } from "@/lib/notify-defaults";

import type { ListRef } from "./join";
import { NotifyJoin } from "./notify-join";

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
