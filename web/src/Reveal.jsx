import { useState } from 'react';

/** Show a long list in pages. Remount the owner (change its `key`) to reset to the first page. */
export function useReveal(total, pageSize = 25) {
  const [visible, setVisible] = useState(pageSize);
  const shown = Math.min(visible, total);
  return {
    shown, pageSize, remaining: total - shown, total,
    more: () => setVisible((count) => count + pageSize),
    all: () => setVisible(total),
    reset: () => setVisible(pageSize),
  };
}

export function RevealFooter({ reveal, noun = 'records', note }) {
  const { shown, remaining, total, pageSize } = reveal;
  if (!total) return null;
  return <footer className="table-footer">
    <p aria-live="polite">Showing {shown} of {total} {noun}{note && <small> · {note}</small>}</p>
    <div className="table-footer-actions">
      {remaining > 0 && <button type="button" className="button secondary" onClick={reveal.more}>Show {Math.min(pageSize, remaining)} more</button>}
      {remaining > pageSize && <button type="button" className="button secondary" onClick={reveal.all}>Show all {total}</button>}
      {shown > pageSize && <button type="button" className="button secondary" onClick={reveal.reset}>Show top {pageSize}</button>}
    </div>
  </footer>;
}
