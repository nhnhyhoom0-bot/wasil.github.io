import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDirectChatId,
  deriveOAuthUsernameBase,
  mapFirebaseAuthError,
  normalizeUsername,
  validateCommunityInput,
  validateGroupInput,
  validateLoginInput,
  validateOAuthProviderId,
  validatePasswordResetEmail,
  validateProfileUpdate,
  validateSignupInput,
  validateStatusInput,
  validateUsernameFormat,
  VALIDATION_LIMITS,
} from './validation';

test('normalizeUsername strips @, trims, and lowercases', () => {
  assert.equal(normalizeUsername('  @Ahmed_Dev99  '), 'ahmed_dev99');
  assert.equal(normalizeUsername('@@sara'), 'sara');
});

test('validateUsernameFormat rejects short, long, or invalid characters', () => {
  assert.equal(validateUsernameFormat('ab').valid, false);
  assert.equal(validateUsernameFormat('a'.repeat(25)).valid, false);
  assert.equal(validateUsernameFormat('ahmed-ali').valid, false);
  assert.equal(validateUsernameFormat('أحمد').valid, false);
  assert.equal(validateUsernameFormat('@ali_2026').valid, true);
});

test('validateSignupInput validates name, username, email, and password', () => {
  const invalid = validateSignupInput({
    displayName: '',
    username: 'a',
    email: 'not-an-email',
    password: '123',
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.displayName);
  assert.ok(invalid.errors.username);
  assert.ok(invalid.errors.email);
  assert.ok(invalid.errors.password);

  const valid = validateSignupInput({
    displayName: 'سارة المنصور',
    username: '@Sara_M',
    email: 'Sara@Example.com',
    password: 'strongPassword123',
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.normalizedUsername, 'sara_m');
  assert.equal(valid.normalizedEmail, 'sara@example.com');
});

test('validateLoginInput checks email format and password presence', () => {
  assert.equal(validateLoginInput({ email: 'bad', password: '' }).valid, false);
  assert.equal(validateLoginInput({ email: 'user@mail.com', password: 'secret' }).valid, true);
});

test('validatePasswordResetEmail validates and normalizes reset email', () => {
  assert.equal(validatePasswordResetEmail('').valid, false);
  assert.equal(validatePasswordResetEmail('not-valid').valid, false);
  const ok = validatePasswordResetEmail('  User@Example.COM  ');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalizedEmail, 'user@example.com');
});

test('validateProfileUpdate enforces bio and banner bounds', () => {
  const tooLongBio = validateProfileUpdate({
    displayName: 'نور',
    bio: 'x'.repeat(VALIDATION_LIMITS.BIO_MAX + 1),
    statusText: 'متاح',
    avatarUrl: '',
    bannerUrl: '',
  });
  assert.equal(tooLongBio.valid, false);

  const valid = validateProfileUpdate({
    displayName: 'نور',
    bio: 'مصممة منتجات رقمية',
    statusText: 'متاحة للنقاش',
    avatarUrl: '',
    bannerUrl: '/src/assets/images/banner_emerald_dunes_1796988276124.jpg',
  });
  assert.equal(valid.valid, true);
});

test('validateGroupInput and validateCommunityInput enforce blueprint constraints', () => {
  assert.equal(
    validateGroupInput({ name: 'مجموعة التصميم', description: 'نقاشات التصميم', participantIds: ['u1', 'u2'] }).valid,
    true
  );
  assert.equal(
    validateGroupInput({ name: '', description: '', participantIds: ['u1'] }).valid,
    false
  );
  assert.equal(
    validateGroupInput({ name: 'Big', description: '', participantIds: Array.from({ length: 51 }, (_, i) => `u${i}`) }).valid,
    false
  );

  assert.equal(validateCommunityInput({ name: 'م', description: '' }).valid, false);
  assert.equal(validateCommunityInput({ name: 'مجتمع المطورين', description: 'أهلاً بكم' }).valid, true);
});

test('validateStatusInput rejects empty status', () => {
  assert.equal(validateStatusInput({ type: 'text', text: '   ', mediaUrl: '' }).valid, false);
  assert.equal(validateStatusInput({ type: 'text', text: 'مساء الخير جميعاً', mediaUrl: '' }).valid, true);
});

test('buildDirectChatId is symmetric regardless of argument order', () => {
  assert.equal(buildDirectChatId('uid_b', 'uid_a'), buildDirectChatId('uid_a', 'uid_b'));
  assert.equal(buildDirectChatId('uid_b', 'uid_a'), 'direct_uid_a_uid_b');
});

test('mapFirebaseAuthError surfaces clear Arabic error for duplicate email', () => {
  const msg = mapFirebaseAuthError({ code: 'auth/email-already-in-use' });
  assert.ok(msg.includes('مستخدم بالفعل'));
});

test('mapFirebaseAuthError maps Discord OAuth errors cleanly', () => {
  const notAllowed = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'discord');
  assert.ok(notAllowed.includes('oidc.discord'));
  const conflict = mapFirebaseAuthError({ code: 'auth/account-exists-with-different-credential' }, 'discord');
  assert.ok(conflict.includes('مسبقاً'));
  const domain = mapFirebaseAuthError({ code: 'auth/unauthorized-domain' }, 'discord');
  assert.ok(domain.includes('Authorized domains'));
});

test('deriveOAuthUsernameBase and validateOAuthProviderId handle Discord handles and Arabic names', () => {
  assert.equal(
    deriveOAuthUsernameBase({ preferredHandle: 'Salah.Dev#0', email: 'salah@example.com', uid: 'Abc12345' }),
    'salah_dev_0'
  );
  assert.equal(
    deriveOAuthUsernameBase({ preferredHandle: null, email: null, displayName: 'أحمد علي', uid: 'DiscordUid99' }),
    'user_discordu'
  );
  assert.equal(validateOAuthProviderId('oidc.discord').valid, true);
  assert.equal(validateOAuthProviderId('  oidc.my-discord_1 ').normalized, 'oidc.my-discord_1');
  assert.equal(validateOAuthProviderId('bad id!').valid, false);
});
