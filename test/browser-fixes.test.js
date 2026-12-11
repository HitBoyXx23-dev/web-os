import test from 'node:test';
import assert from 'node:assert/strict';
import { choose } from '../lib/youtube.js';

const format = (height, url = 'https://media.example/video.mp4') => ({
  height, qualityLabel: height + 'p', url, bitrate: height * 1000,
  type: 'video/mp4; codecs="avc1.64001f"',
});

test('prefers a muxed H.264 MP4 at or below 480p', () => {
  const result = choose({ formatStreams: [format(1080), format(480), format(360)] });
  assert.equal(result.video.height, 480);
  assert.equal(result.audio, null);
});

test('uses a lower-resolution adaptive video and a separate audio stream', () => {
  const result = choose({ adaptiveFormats: [
    format(1080), format(480),
    { url: 'https://media.example/audio.m4a', type: 'audio/mp4; codecs="mp4a.40.2"', bitrate: 128000 },
  ] });
  assert.equal(result.video.height, 480);
  assert.match(result.audio.url, /audio\.m4a$/);
});

test('rejects non-HTTPS media URLs', () => {
  const result = choose({ formatStreams: [format(480, 'http://media.example/video.mp4')] });
  assert.equal(result.video, undefined);
});

test('returns no streams for empty or malformed metadata', () => {
  assert.deepEqual(choose({}), { video: undefined, audio: undefined });
  assert.deepEqual(choose(null), { video: undefined, audio: undefined });
});
