import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PATTERNS,
  VALIDATION_LIMITS,
  validateCommunityInput,
  validateGroupInput,
  validateProfileUpdate,
  validateSignupInput,
  validateStatusInput,
} from './src/utils/validation';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<string, unknown>;
  firestore: Record<string, unknown>;
};

test('firestore.rules enforces global safety net and rules_version 2', () => {
  assert.match(rulesContent, /rules_version = '2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('every collection in firebase-blueprint.json has a matching rules block', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.length >= 12);
  assert.match(rulesContent, /match \/users\/\{userId\}/);
  assert.match(rulesContent, /match \/private\/\{docId\}/);
  assert.match(rulesContent, /match \/usernames\/\{username\}/);
  assert.match(rulesContent, /match \/chats\/\{chatId\}/);
  assert.match(rulesContent, /match \/members\/\{memberId\}/);
  assert.match(rulesContent, /match \/messages\/\{messageId\}/);
  assert.match(rulesContent, /match \/reactions\/\{userId\}/);
  assert.match(rulesContent, /match \/communities\/\{communityId\}/);
  assert.match(rulesContent, /match \/announcements\/\{announcementId\}/);
  assert.match(rulesContent, /match \/statuses\/\{statusId\}/);
  assert.match(rulesContent, /match \/views\/\{viewerId\}/);
  assert.match(rulesContent, /match \/calls\/\{callId\}/);
  assert.match(rulesContent, /match \/candidates\/\{candidateId\}/);
});

test('Dirty Dozen: PII isolation and no blanket list reads', () => {
  // Private info restricted to owner
  assert.match(rulesContent, /match \/private\/\{docId\}[\s\S]*allow get: if isOwner\(userId\)/);
  assert.match(rulesContent, /match \/private\/\{docId\}[\s\S]*allow list: if false;/);
  // Username directory scraping blocked
  assert.match(rulesContent, /match \/usernames\/\{username\}[\s\S]*allow list: if false;/);
  // No blanket `allow read: if isSignedIn();` anywhere
  assert.equal(/allow\s+(read|list)\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rulesContent), false);
});

test('Dirty Dozen: validation helpers enforce strict keys, temporal integrity, and size limits', () => {
  assert.match(rulesContent, /keys\(\)\.hasAll\(/);
  assert.match(rulesContent, /keys\(\)\.hasOnly\(/);
  assert.match(rulesContent, /createdAt == request\.time/);
  assert.match(rulesContent, /updatedAt == request\.time/);
  assert.match(rulesContent, /diff\(resource\.data\)\.affectedKeys\(\)\.hasOnly\(/);
});

test('Client validation mirrors blueprint limits for Dirty Dozen payload rejection', () => {
  // Resource poisoning > 220 char bio
  assert.equal(
    validateProfileUpdate({
      displayName: 'User',
      bio: 'a'.repeat(VALIDATION_LIMITS.BIO_MAX + 1),
      statusText: '',
      avatarUrl: '',
      bannerUrl: '',
    }).valid,
    false
  );

  // Oversized ID/username rejected
  assert.equal(PATTERNS.USERNAME.test('bad-handle!'), false);
  assert.equal(
    validateSignupInput({
      displayName: 'Test',
      username: 'bad handle',
      email: 'a@b.com',
      password: 'password123',
    }).valid,
    false
  );

  // Unbounded participants (>50) rejected
  assert.equal(
    validateGroupInput({
      name: 'Group',
      description: '',
      participantIds: Array.from({ length: 51 }, (_, i) => `u_${i}`),
    }).valid,
    false
  );

  assert.equal(validateCommunityInput({ name: 'x', description: '' }).valid, false);
  assert.equal(validateStatusInput({ type: 'text', text: '', mediaUrl: '' }).valid, false);
});
