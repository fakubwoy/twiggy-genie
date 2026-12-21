import type { ReactNode } from "react";

const BULLET = /^\s*[-*•]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

/**
 * A tiny Markdown subset for Genie's replies: paragraphs, bullet and numbered
 * lists, **bold**, *italic* and `code`. It builds React elements, never HTML
 * strings, so text from the model (which can quote restaurant data) cannot
 * inject markup.
 */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) {
      i++;
      continue;
    }
    if (BULLET.test(lines[i]) || NUMBERED.test(lines[i])) {
      const marker = NUMBERED.test(lines[i]) ? NUMBERED : BULLET;
      // Each item is its first line plus any indented lines under it (sub-bullets, details).
      const items: string[][] = [];
      while (i < lines.length) {
        // Models often put a blank line between items; the list goes on if the next text line continues it.
        if (!lines[i].trim()) {
          const next = lines.slice(i).find((l) => l.trim());
          if (next && (marker.test(next) || /^\s{2,}\S/.test(next))) {
            i++;
            continue;
          }
          break;
        }
        if (marker.test(lines[i])) items.push([lines[i].replace(marker, "")]);
        else if (items.length && /^\s{2,}\S/.test(lines[i])) items[items.length - 1].push(lines[i].replace(BULLET, "").trim());
        else break;
        i++;
      }
      const lis = items.map((parts, k) => (
        <li key={k}>
          {parts.map((p, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {inline(p)}
            </span>
          ))}
        </li>
      ));
      blocks.push(marker === NUMBERED ? <ol key={i}>{lis}</ol> : <ul key={i}>{lis}</ul>);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !BULLET.test(lines[i]) && !NUMBERED.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={i}>{inline(para.join(" ").replace(/^#+\s*/, ""))}</p>);
  }
  return <>{blocks}</>;
}

function inline(text: string): ReactNode[] {
  // Split on **bold**, `code` and *italic*, keeping the delimiters to know which is which.
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}
