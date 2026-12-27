import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { hasPortalOvershoot, startPortalMotionSampling } from '../../tools/client/map-observation.mjs';
import { runtimeLayout as layout } from '../../tools/client/runtime-layout.mjs';

test('portal rebound survives a smaller radius on a later orbit', () => {
  assert.ok(hasPortalOvershoot([80.6, 57.5, 32.6, 51.3, 31.2, 31.5]));
  assert.ok(!hasPortalOvershoot([80, 57, 40, 32]), 'inward motion alone');
  assert.ok(!hasPortalOvershoot([80, 48, 65]), 'insufficient inward travel');
  assert.ok(!hasPortalOvershoot([80, 32, 40]), 'insufficient rebound');
  assert.ok(!hasPortalOvershoot([80, 55, 70, 32, 34]), 'rebound precedes the inward swing');
});

test('portal sampling spans slow screenshots until explicitly stopped', async () => {
  const memory = new ArrayBuffer(16 * 1024 * 1024);
  const Module = { HEAPU32: new Uint32Array(memory), HEAPF32: new Float32Array(memory) };
  const put = (at, value) => { Module.HEAPU32[at >>> 2] = value; };
  const handle = layout.entity.indexMask + 2;
  const chunk = 1024, entity = chunk + layout.entity.bytes, transform = 4096;
  put(layout.globals.world + layout.world.entityChunks, chunk);
  put(entity + layout.entity.handle, handle);
  put(entity + layout.entity.transform, transform);
  Module.HEAPF32[(transform + layout.transform.x) >>> 2] = 10;
  Module.HEAPF32[(transform + layout.transform.y) >>> 2] = 20;
  let now = 0, sample, cleared = false;
  const window = { __worldProbe: {} };
  const context = vm.createContext({
    Module, window, performance: { now: () => now },
    setInterval(callback, ms) {
      assert.equal(ms, 30);
      sample = callback;
      return 7;
    },
    clearInterval(timer) {
      assert.equal(timer, 7);
      cleared = true;
    },
  });
  const page = { evaluate(fn, argument) {
    context.argument = argument;
    return vm.runInContext(`(${fn.toString()})(argument)`, context);
  } };
  const stop = await startPortalMotionSampling(page, { player: { handle }, petals: [] });
  now = 5000;
  Module.HEAPF32[(transform + layout.transform.x) >>> 2] = 30;
  sample();
  const samples = await stop();
  assert.equal(samples.length, 2, 'A slow capture must not end sampling after three seconds');
  assert.equal(samples[0].player.x, 10);
  assert.equal(samples[1].player.x, 30);
  assert.equal(samples[1].elapsedMs, 5000);
  assert.equal(cleared, true);
  assert.equal(window.__worldProbe.portalMotion, undefined);
});
