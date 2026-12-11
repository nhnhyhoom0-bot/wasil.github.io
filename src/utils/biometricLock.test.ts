import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  hashPin,
  mapWebAuthnError,
  shouldAutoLock,
  validatePinFormat,
  verifyPin,
  type BiometricLockConfig,
} from './biometricLock';

test('bytesToBase64Url and base64UrlToBytes roundtrip cleanly', () => {
  const sample = new Uint8Array([0, 15, 255, 62, 63, 128, 42, 99]);
  const encoded = bytesToBase64Url(sample);
  assert.equal(encoded.includes('+'), false);
  assert.equal(encoded.includes('/'), false);
  assert.equal(encoded.includes('='), false);
  const decoded = base64UrlToBytes(encoded);
  assert.deepEqual(decoded, sample);
});

test('validatePinFormat accepts 4-6 digits and rejects non-digits or invalid lengths', () => {
  assert.equal(validatePinFormat('123').valid, false);
  assert.equal(validatePinFormat('1234567').valid, false);
  assert.equal(validatePinFormat('12ab').valid, false);
  assert.equal(validatePinFormat('1234').valid, true);
  assert.equal(validatePinFormat('123456').valid, true);
});

test('hashPin and verifyPin isolate per uid and validate correctly', async () => {
  const hashA = await hashPin('4829', 'uid_alpha');
  const hashB = await hashPin('4829', 'uid_beta');
  assert.notEqual(hashA, hashB);
  assert.equal(hashA.length, 64);

  assert.equal(await verifyPin('4829', 'uid_alpha', hashA), true);
  assert.equal(await verifyPin('0000', 'uid_alpha', hashA), false);
  assert.equal(await verifyPin('4829', 'uid_beta', hashA), false);
});

test('shouldAutoLock respects enabled flag and inactivity intervals', () => {
  const base: BiometricLockConfig = {
    enabled: true,
    uid: 'u1',
    credentialId: 'cred1',
    pinHash: '',
    autoLockMinutes: 0,
    updatedAt: 1000,
  };
  assert.equal(shouldAutoLock(null, 1000, 2000), false);
  assert.equal(shouldAutoLock({ ...base, enabled: false }, 1000, 9999999), false);
  assert.equal(shouldAutoLock(base, 1000, 1005), true);

  const fiveMin = { ...base, autoLockMinutes: 5 as const };
  assert.equal(shouldAutoLock(fiveMin, 10_000, 10_000 + 4 * 60 * 1000), false);
  assert.equal(shouldAutoLock(fiveMin, 10_000, 10_000 + 5 * 60 * 1000), true);
});

test('mapWebAuthnError returns clear Arabic messages for iframe blocks and cancellations', () => {
  const sec = mapWebAuthnError({ name: 'SecurityError', message: 'Permissions Policy' });
  assert.equal(sec.code, 'BLOCKED_IN_FRAME');
  assert.equal(sec.blockedOrUnavailable, true);

  const cancel = mapWebAuthnError({ name: 'NotAllowedError', message: 'cancelled' });
  assert.equal(cancel.code, 'NOT_ALLOWED');
  assert.equal(cancel.blockedOrUnavailable, false);
});
