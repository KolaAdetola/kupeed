import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import {
  LEGAL_PATHS,
  LEGAL_TOKENS,
  LEGAL_UPDATED,
  LEGAL_VERSIONS,
  REQUIRED_DOCUMENTS,
  copy,
  type LegalDocument,
} from "@campus/shared";
import { Markdown } from "@/lib/markdown";

const c = copy.legal;

/** Read once and cached: the legal text only changes when we deploy. (Under Cache Components, file reads must be cached.) */
async function loadSource(doc: LegalDocument) {
  "use cache";
  const file = path.join(process.cwd(), "content", "legal", `${doc}.md`);
  return readFile(file, "utf8");
}

/** A public legal page: version and date at the top, then the markdown from content/legal/<doc>.md. */
export async function LegalDocumentPage({ doc }: { doc: LegalDocument }) {
  const source = (await loadSource(doc)).replace(/\{\{(\w+)\}\}/g, (whole, key: string) =>
    key in LEGAL_TOKENS ? LEGAL_TOKENS[key as keyof typeof LEGAL_TOKENS] : whole,
  );
  const date = new Date(`${LEGAL_UPDATED[doc]}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 px-6 pt-8 pb-12">
      <Link
        href="/"
        aria-label={c.back}
        className="flex size-12 items-center justify-center rounded-2xl bg-card text-indigo shadow-soft dark:text-ink"
      >
        <ArrowLeft aria-hidden className="size-5" />
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="font-display text-3xl leading-tight font-bold text-indigo dark:text-ink">{c.docs[doc].title}</h1>
        <p className="text-sm text-muted">{c.versionLine(LEGAL_VERSIONS[doc], date)}</p>
      </header>
      <Markdown source={source} />
      <nav aria-label={c.otherDocs} className="mt-6 flex flex-col gap-2 border-t border-line pt-4 text-sm">
        <span className="text-muted">{c.otherDocs}</span>
        {REQUIRED_DOCUMENTS.filter((d) => d !== doc).map((d) => (
          <Link key={d} href={LEGAL_PATHS[d]} className="inline-flex min-h-11 items-center font-bold text-coral-text underline underline-offset-4">
            {c.docs[d].title}
          </Link>
        ))}
      </nav>
    </main>
  );
}
