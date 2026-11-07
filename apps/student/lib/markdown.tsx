import { Fragment, type ReactNode } from "react";
import Link from "next/link";

/**
 * A deliberately tiny markdown renderer for our own legal text: ## / ### headings, paragraphs,
 * "- " lists, **bold** and [links](url). Everything goes through React, so nothing is injected as HTML.
 */

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let i = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${i++}`;
    if (m[1] !== undefined) {
      out.push(<strong key={key}>{inline(m[1], key)}</strong>);
    } else {
      const href = m[3];
      const cls = "font-bold text-coral-text underline underline-offset-4";
      out.push(
        href.startsWith("/") ? (
          <Link key={key} href={href} className={cls}>{m[2]}</Link>
        ) : (
          <a key={key} href={href} className={cls} rel="noopener noreferrer">{m[2]}</a>
        ),
      );
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source }: { source: string }) {
  const blocks: ReactNode[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  let list: string[] = [];

  const flushPara = () => {
    if (!para.length) return;
    const k = `p${blocks.length}`;
    blocks.push(<p key={k} className="leading-relaxed">{inline(para.join(" "), k)}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list.length) return;
    const k = `l${blocks.length}`;
    blocks.push(
      <ul key={k} className="list-disc space-y-1.5 pl-5 leading-relaxed">
        {list.map((item, n) => <li key={n}>{inline(item, `${k}-${n}`)}</li>)}
      </ul>,
    );
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { flushPara(); flushList(); continue; }
    const heading = /^(#{2,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushPara(); flushList();
      const k = `h${blocks.length}`;
      blocks.push(
        heading[1].length === 2
          ? <h2 key={k} className="mt-4 font-display text-xl font-bold text-indigo dark:text-ink">{inline(heading[2], k)}</h2>
          : <h3 key={k} className="mt-2 font-bold">{inline(heading[2], k)}</h3>,
      );
      continue;
    }
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) { flushPara(); list.push(item[1]); continue; }
    flushList();
    para.push(line.trim());
  }
  flushPara(); flushList();

  return <Fragment>{blocks}</Fragment>;
}
