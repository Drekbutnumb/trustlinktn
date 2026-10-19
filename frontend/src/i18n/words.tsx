import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";

import { MoreWords } from "./MoreWords";
import { pickNamespaces, WORDS, type WordsKey } from "./namespaces";

export async function Words({ of, children }: { of: WordsKey; children: ReactNode }) {
  const own = WORDS[of];
  if (!own.length) return children;
  const messages = await getMessages();
  return <MoreWords messages={pickNamespaces(messages, own)}>{children}</MoreWords>;
}
