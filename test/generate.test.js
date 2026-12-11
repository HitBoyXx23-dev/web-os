import test from 'node:test';
import assert from 'node:assert/strict';
import { imageOptions } from '../lib/generate.js';

test('imageOptions rejects an empty prompt', () => {
  assert.equal(imageOptions(new URLSearchParams()), null);
});

test('imageOptions clamps dimensions to supported bounds', () => {
  const result = imageOptions(new URLSearchParams({ prompt: 'a lighthouse', width: '4000', height: '4000' }));
  assert.ok(result);
  assert.ok(result.width <= 768 && result.height <= 768);
  assert.ok(result.width >= 256 && result.height >= 256);
  assert.ok(result.width * result.height <= 768 * 768);
});

test('imageOptions accepts supported safe styles', () => {
  const result = imageOptions(new URLSearchParams({ prompt: 'a red fox', style: 'illustration' }));
  assert.ok(result);
  assert.equal(result.open, false);
  assert.equal(result.width, 768);
  assert.equal(result.height, 768);
});

test('open styles reject prompts containing youth-related terms', () => {
  const result = imageOptions(new URLSearchParams({ prompt: 'a child in a garden', style: 'uncensored' }));
  assert.deepEqual(result, { blocked: true });
});

test('unknown styles fall back to the base image style', () => {
  const result = imageOptions(new URLSearchParams({ prompt: 'a mountain', style: 'not-a-style' }));
  assert.ok(result);
  assert.equal(result.open, false);
});
