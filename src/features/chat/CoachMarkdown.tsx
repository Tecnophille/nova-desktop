import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+?\*\*|\*(?!\*)[^*]+?\*|`[^`]+`)/g);
  return parts.filter(Boolean).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2 && !part.startsWith("**")) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    return <span key={i}>{part}</span>;
  });
}

type Block =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] };

function blocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const ul = line.match(/^\s*[-•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul) {
      const items = [ul[1]];
      i += 1;
      while (i < lines.length) {
        const next = lines[i].match(/^\s*[-•]\s+(.*)$/);
        if (!next) break;
        items.push(next[1]);
        i += 1;
      }
      out.push({ kind: "ul", items });
      continue;
    }
    if (ol) {
      const items = [ol[1]];
      i += 1;
      while (i < lines.length) {
        const next = lines[i].match(/^\s*\d+[.)]\s+(.*)$/);
        if (!next) break;
        items.push(next[1]);
        i += 1;
      }
      out.push({ kind: "ol", items });
      continue;
    }
    const para = [line.trim()];
    i += 1;
    while (i < lines.length && lines[i].trim() && !/^\s*[-•]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i])) {
      para.push(lines[i].trim());
      i += 1;
    }
    out.push({ kind: "p", text: para.join(" ") });
  }
  return out;
}

export function CoachMarkdown({ text }: { text: string }) {
  const parsed = blocks(text.trim());
  if (!parsed.length) return null;
  return (
    <div className="bubble-md">
      {parsed.map((block, i) => {
        if (block.kind === "ul") {
          return (
            <ul key={i}>
              {block.items.map((item, j) => (
                <li key={j}>{inline(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={i}>
              {block.items.map((item, j) => (
                <li key={j}>{inline(item)}</li>
              ))}
            </ol>
          );
        }
        return <p key={i}>{inline(block.text)}</p>;
      })}
    </div>
  );
}
