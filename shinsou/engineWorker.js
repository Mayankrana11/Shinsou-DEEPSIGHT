/* eslint-disable */
importScripts('/engine/engine.js');
const modulePromise = self.createEngineModule();

self.onmessage = async (e) => {
  const { id, startFen, moves, timeMs, maxDepth } = e.data;
  try {
    const mod = await modulePromise;
    const out = mod.ccall(
      'search_position',
      'string',
      ['string', 'string', 'number', 'number'],
      [startFen, moves, timeMs, maxDepth]
    );
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err) });
  }
};
