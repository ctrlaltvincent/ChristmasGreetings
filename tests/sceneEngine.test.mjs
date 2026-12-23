import test from "node:test";
import assert from "node:assert/strict";
import {
  DURATION_SEC,
  MP4_FRAMES,
  GIF_FRAMES,
  computeRotationAngle,
  computePhaseWeights,
  buildTreeParticles,
  buildSnowflakes,
  projectTreePoint
} from "../src/sceneEngine.js";

test("the square clip opens at a preset angle and turns slowly for eleven seconds", () => {
  assert.equal(computeRotationAngle(0), 0.6);
  assert.ok(Math.abs(computeRotationAngle(1) - 0.6 - 14 * Math.PI / 180) < 1e-9);
  assert.equal(DURATION_SEC, 11);
  assert.equal(MP4_FRAMES, 264);
  assert.equal(GIF_FRAMES, 220);
});

test("the envelope opens after the tree and displays the name before the fixed greeting", () => {
  assert.equal(computePhaseWeights(0).phase, "snow");
  assert.equal(computePhaseWeights(2).phase, "growth");
  assert.equal(computePhaseWeights(6.6).envelope, 0);
  const popped = computePhaseWeights(7.35);
  assert.equal(popped.envelope, 1);
  assert.equal(popped.card, 0);
  assert.equal(popped.greetingAlpha, 0);
  const writing = computePhaseWeights(7.95);
  assert.ok(writing.flap > 0 && writing.card > 0 && writing.nameAlpha > 0);
  assert.ok(writing.greetingAlpha < writing.nameAlpha);
  for (const t of [8.2, 10.6, 11]) {
    const hold = computePhaseWeights(t);
    assert.equal(hold.card, 1);
    assert.equal(hold.nameAlpha, 1);
    assert.equal(hold.greetingAlpha, 1);
    assert.equal(hold.sceneAlpha, 1);
  }
  assert.equal(computePhaseWeights(11, "gif").sceneAlpha, 0);
});

test("the tree grows bottom up with staggered release of decorations", () => {
  const tree = buildTreeParticles();
  const first = Math.min(...tree.filter(p => p.kind === "branch" && p.y > 0.7).map(p => p.appearsAt));
  const last = Math.max(...tree.filter(p => p.kind === "branch" && p.y < 0.25).map(p => p.appearsAt));
  assert.ok(first >= 0.4 && last <= 3.9 && last - first > 2);
  assert.ok(tree.some(p => p.kind === "garland" && p.appearsAt >= 3.9));
  assert.ok(tree.filter(p => p.kind === "light").every(p => p.appearsAt >= 5.6));
});

test("tree model has dense ASCII particles within the square view", () => {
  const particles = buildTreeParticles();
  assert.ok(particles.length >= 1500 && particles.length <= 4200, `count=${particles.length}`);

  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of particles) {
    const proj = projectTreePoint(p, 0, 720);
    if (proj.sy < minY) minY = proj.sy;
    if (proj.sy > maxY) maxY = proj.sy;
  }
  assert.ok(minY >= 720 * 0.07, `minY=${minY}`);
  assert.ok(maxY <= 720 * 0.90, `maxY=${maxY}`);

  const flakes = buildSnowflakes();
  assert.ok(flakes.length >= 60);
  for (const f of flakes) {
    assert.ok(Number.isInteger(f.cyclesY) && f.cyclesY >= 1);
    assert.ok(Number.isInteger(f.swayCycles) && f.swayCycles >= 1);
  }
});
