import { Fragment, type ReactNode } from 'react';

/** Inline markup: **bold**, *italic*, `code`. */
export function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  // An italic * must not follow a letter/digit/*, so math like ℤ*ₚ or 2*3 stays literal.
  const re = /(\*\*[^*]+\*\*|`[^`]+`|(?<![\p{L}\p{N}*])\*[^*\s][^*]*\*)/gu;
  let last = 0, k = 0;
  for (let m; (m = re.exec(text));) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) out.push(<strong key={k++}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={k++}>{t.slice(1, -1)}</code>);
    else out.push(<em key={k++}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Paragraphs separated by blank lines; lines starting "- " become a list. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n\s*\n/).map((para, i) => {
        const lines = para.split('\n');
        if (lines.every((l) => l.trim().startsWith('- ')))
          return <ul key={i}>{lines.map((l, j) => <li key={j}>{renderInline(l.trim().slice(2))}</li>)}</ul>;
        return <p key={i}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{renderInline(l)}</Fragment>)}</p>;
      })}
    </>
  );
}
