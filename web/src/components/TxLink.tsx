import { txUrl } from "@/lib/env";

/** A transaction hash that opens the explorer. On a local fork there's no explorer, so it's plain text. */
export function TxLink({ hash, failed, label }: { hash: string; failed?: boolean; label?: string }) {
  const url = txUrl(hash);
  const text = `${hash.slice(0, 10)}…${hash.slice(-6)}`;
  const tag = failed ? <span className="tx-tag tx-tag-failed">failed, as intended</span> : null;
  if (!url) {
    return (
      <span className="tx">
        {label ? <span className="tx-label">{label}</span> : null}
        <code>{text}</code>
        {tag}
      </span>
    );
  }
  return (
    <span className="tx">
      {label ? <span className="tx-label">{label}</span> : null}
      <a href={url} target="_blank" rel="noreferrer">
        <code>{text}</code>
        <span aria-hidden="true"> ↗</span>
      </a>
      {tag}
    </span>
  );
}
