import React, { useEffect, useState } from 'react';

/** Long enough for an MUI dialog's closing fade (225 ms) to finish. */
const CLOSE_GRACE_MS = 400;

/**
 * Renders a dialog only while it is open, and briefly after, so it can fade out.
 *
 * A closed MUI dialog shows nothing, but the component that wraps it still builds all of its
 * contents on every render of its parent. Under the editor that was most of the cost of each
 * render — a zoom step, a selection change — for dialogs nobody had opened.
 */
export function MountWhileOpen({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }

    const timer = window.setTimeout(() => setMounted(false), CLOSE_GRACE_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  return open || mounted ? <>{children}</> : null;
}
