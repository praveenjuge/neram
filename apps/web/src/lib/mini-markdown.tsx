import { Fragment } from "react";
import type { ReactNode } from "react";

// A small Markdown subset for task descriptions: paragraphs, "-" or "*"
// lists, `code`, **bold**, *italic*, [links](https://…) and bare URLs. It
// builds React elements (never HTML strings), so nothing is injected.

const INLINE =
  /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(\[[^\]]+\]\(https?:\/\/[^\s)]+\))|(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

function inline(text: string, keyPrefix: string): Array<ReactNode> {
  const out: Array<ReactNode> = [];
  let last = 0;
  let index = 0;
  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0;
    if (start > last) {
      out.push(text.slice(last, start));
    }
    const token = match[0];
    const key = `${keyPrefix}-${index++}`;
    if (match[1]) {
      out.push(
        <code className="rounded bg-muted px-1 py-0.5 text-[0.85em]" key={key}>
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      out.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (match[3]) {
      out.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else {
      const link = /^\[([^\]]+)\]\((.+)\)$/.exec(token);
      const href = link ? link[2] : token;
      out.push(
        <a
          className="underline underline-offset-2 hover:text-muted-foreground"
          href={href}
          key={key}
          onClick={(event) => event.stopPropagation()}
          rel="noreferrer"
          target="_blank"
        >
          {link ? link[1] : token}
        </a>,
      );
    }
    last = start + token.length;
  }
  if (last < text.length) {
    out.push(text.slice(last));
  }
  return out;
}

export function MiniMarkdown({ text }: { text: string }) {
  const blocks = text.trim().split(/\n{2,}/);
  return (
    <>
      {blocks.map((block, blockIndex) => {
        const lines = block.split("\n");
        if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
          return (
            <ul className="my-1 list-disc pl-5" key={blockIndex}>
              {lines.map((line, lineIndex) => (
                <li key={lineIndex}>
                  {inline(line.replace(/^\s*[-*]\s+/, ""), `${blockIndex}-${lineIndex}`)}
                </li>
              ))}
            </ul>
          );
        }
        return (
          <p className="my-1" key={blockIndex}>
            {lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                {inline(line, `${blockIndex}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}
