'use strict';

function createProviderQueue(options = {}) {
  const concurrency = Math.max(1, Math.min(8, Math.floor(Number(options.concurrency) || 1)));
  const maxQueued = Math.max(1, Math.min(5000, Math.floor(Number(options.maxQueued) || 300)));
  const minIntervalMs = Math.max(0, Math.min(60000, Number(options.minIntervalMs) || 0));
  const agingIntervalMs = Math.max(1000, Math.min(60000, Number(options.agingIntervalMs) || 15000));
  const now = options.now || (() => Date.now());
  let queue = [];
  let active = 0;
  let started = 0;
  let completed = 0;
  let failed = 0;
  let lastStartedAt = 0;
  let dispatchTimer = null;
  const lastClientByPriority = new Map();

  function effectivePriority(item, time) {
    return item.priority + Math.floor(Math.max(0, time - item.queuedAt) / agingIntervalMs);
  }

  function takeNext() {
    if (!queue.length) return null;
    const time = now();
    let highest = -Infinity;
    for (const item of queue) highest = Math.max(highest, effectivePriority(item, time));
    const candidates = queue.filter((item) => effectivePriority(item, time) === highest);
    const lastClient = lastClientByPriority.get(highest);
    const chosen = candidates.find((item) => item.clientId !== lastClient) || candidates[0];
    queue.splice(queue.indexOf(chosen), 1);
    lastClientByPriority.set(highest, chosen.clientId);
    return chosen;
  }

  function schedule() {
    if (dispatchTimer || active >= concurrency || !queue.length) return;
    const wait = Math.max(0, minIntervalMs - (now() - lastStartedAt));
    dispatchTimer = setTimeout(() => {
      dispatchTimer = null;
      pump();
    }, wait);
  }

  function pump() {
    while (active < concurrency && queue.length) {
      // minIntervalMs controls the spacing between starts across the entire
      // queue, even when concurrency allows more than one request in flight.
      if (minIntervalMs > 0 && now() - lastStartedAt < minIntervalMs) {
        schedule();
        return;
      }
      const item = takeNext();
      if (!item) return;
      active += 1;
      started += 1;
      lastStartedAt = now();

      Promise.resolve()
        .then(item.task)
        .then((value) => {
          completed += 1;
          item.resolve(value);
        }, (error) => {
          failed += 1;
          item.reject(error);
        })
        .finally(() => {
          active = Math.max(0, active - 1);
          pump();
        });
    }
  }

  function run(task, request = {}) {
    if (typeof task !== 'function') {
      return Promise.reject(new TypeError('Queue task must be a function.'));
    }
    if (queue.length >= maxQueued) {
      const error = new Error('The stream provider queue is full. Retry shortly.');
      error.code = 'PROVIDER_QUEUE_FULL';
      error.retryAfterMs = Math.max(1000, minIntervalMs);
      return Promise.reject(error);
    }
    return new Promise((resolve, reject) => {
      queue.push({
        task,
        resolve,
        reject,
        priority: Math.max(0, Math.min(10, Number(request.priority) || 0)),
        clientId: String(request.clientId || 'anonymous').slice(0, 128),
        queuedAt: now()
      });
      pump();
    });
  }

  function getStats() {
    return {
      concurrency,
      active,
      queued: queue.length,
      maxQueued,
      started,
      completed,
      failed,
      minIntervalMs,
      lastStartedAt
    };
  }

  function close(error = new Error('The stream provider queue is shutting down.')) {
    if (dispatchTimer) clearTimeout(dispatchTimer);
    dispatchTimer = null;
    const pending = queue;
    queue = [];
    for (const item of pending) item.reject(error);
  }

  return { run, getStats, close };
}

module.exports = { createProviderQueue };
