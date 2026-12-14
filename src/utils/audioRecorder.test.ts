import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWaveformSeedBars,
  formatAudioDuration,
  mapMicrophoneError,
} from './audioRecorder';

test('formatAudioDuration formats seconds into m:ss cleanly', () => {
  assert.equal(formatAudioDuration(0), '0:00');
  assert.equal(formatAudioDuration(7), '0:07');
  assert.equal(formatAudioDuration(65), '1:05');
  assert.equal(formatAudioDuration(-3), '0:00');
  assert.equal(formatAudioDuration(Number.NaN), '0:00');
});

test('mapMicrophoneError returns clear Arabic messages for mic denials and missing devices', () => {
  assert.ok(mapMicrophoneError({ name: 'NotAllowedError' }).includes('رفض إذن الميكروفون'));
  assert.ok(mapMicrophoneError({ name: 'NotFoundError' }).includes('لم يتم العثور على ميكروفون'));
  assert.ok(mapMicrophoneError({ name: 'NotReadableError' }).includes('مستخدم حالياً'));
});

test('buildWaveformSeedBars generates deterministic bounded heights', () => {
  const a = buildWaveformSeedBars('msg_123', 16);
  const b = buildWaveformSeedBars('msg_123', 16);
  assert.deepEqual(a, b);
  assert.equal(a.length, 16);
  assert.ok(a.every((h) => h >= 0.25 && h <= 1));
});
