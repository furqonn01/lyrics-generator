/**
 * Creates a high-resolution ticker backed by an inline Blob Web Worker.
 * Unlike `requestAnimationFrame` or main-thread `setInterval`, Web Worker timers
 * are not suspended when a browser tab goes into the background.
 */
export function createWorkerTicker(fps: number, onTick: () => void): () => void {
  const safeFps = Math.max(1, Math.min(120, Math.round(fps)));
  const intervalMs = Math.max(8, Math.round(1000 / safeFps));

  let stopped = false;

  if (typeof Worker !== 'undefined' && typeof URL.createObjectURL === 'function') {
    try {
      const workerCode = `
        let timerId = null;
        self.onmessage = function(e) {
          if (e.data && e.data.type === 'start') {
            if (timerId !== null) clearInterval(timerId);
            timerId = setInterval(function() { self.postMessage(0); }, e.data.intervalMs);
          } else if (e.data && e.data.type === 'stop') {
            if (timerId !== null) clearInterval(timerId);
            timerId = null;
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      const worker = new Worker(workerUrl);

      worker.onmessage = () => {
        if (!stopped) onTick();
      };

      worker.postMessage({ type: 'start', intervalMs });

      return () => {
        if (stopped) return;
        stopped = true;
        try {
          worker.postMessage({ type: 'stop' });
        } catch {
          // Ignore postMessage errors if worker already closed
        }
        worker.terminate();
        URL.revokeObjectURL(workerUrl);
      };
    } catch {
      // Fall back to window.setInterval below
    }
  }

  const fallbackId = window.setInterval(() => {
    if (!stopped) onTick();
  }, intervalMs);

  return () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(fallbackId);
  };
}
