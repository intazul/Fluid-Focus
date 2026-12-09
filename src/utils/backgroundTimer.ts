/**
 * Dedicated Web Worker ticker that resists background-tab throttling so
 * wall-clock completion chimes, milestone alerts, and XP checkpoints stay
 * responsive even when the app is minimized or hidden.
 */
export function createBackgroundTicker(onTick: () => void, intervalMs = 250): () => void {
  if (typeof window === 'undefined') return () => {};

  let worker: Worker | null = null;
  let workerUrl: string | null = null;
  let fallbackId: number | null = null;

  try {
    if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
      const workerCode = `
        let timerId = null;
        self.onmessage = function(e) {
          if (e.data === 'start') {
            if (timerId !== null) clearInterval(timerId);
            timerId = setInterval(function() { self.postMessage('tick'); }, ${Math.max(100, intervalMs)});
          } else if (e.data === 'stop') {
            if (timerId !== null) {
              clearInterval(timerId);
              timerId = null;
            }
          }
        };
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = () => onTick();
      worker.postMessage('start');
    }
  } catch {
    worker = null;
  }

  // Backup main-thread interval in case CSP blocks Blob Workers
  fallbackId = window.setInterval(() => onTick(), Math.max(200, intervalMs));

  return () => {
    if (fallbackId !== null) {
      window.clearInterval(fallbackId);
      fallbackId = null;
    }
    if (worker) {
      try {
        worker.postMessage('stop');
        worker.terminate();
      } catch {
        // ignore
      }
      worker = null;
    }
    if (workerUrl) {
      try {
        URL.revokeObjectURL(workerUrl);
      } catch {
        // ignore
      }
      workerUrl = null;
    }
  };
}
