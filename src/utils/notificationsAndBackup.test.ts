import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatMessage } from '../types/models';
import {
  createDefaultNotificationPrefs,
  formatChatTranscriptForExport,
  formatUnreadTitle,
  isChatUnread,
  sanitizeExportFileName,
  toggleIdInList,
} from './notificationsAndBackup';

test('isChatUnread detects unread messages from others accurately', () => {
  assert.equal(isChatUnread(2000, 1000, 'طارق', 'نورة'), true);
  assert.equal(isChatUnread(2000, 2000, 'طارق', 'نورة'), false);
  assert.equal(isChatUnread(2000, 2500, 'طارق', 'نورة'), false);
  assert.equal(isChatUnread(2000, 1000, 'نورة', 'نورة'), false);
  assert.equal(isChatUnread(0, 0, 'طارق', 'نورة'), false);
});

test('formatUnreadTitle prefixes unread count and caps above 99', () => {
  assert.equal(formatUnreadTitle('تواصل — Wasil', 0), 'تواصل — Wasil');
  assert.equal(formatUnreadTitle('تواصل — Wasil', 3), '(3) تواصل — Wasil');
  assert.equal(formatUnreadTitle('تواصل — Wasil', 142), '(99+) تواصل — Wasil');
});

test('toggleIdInList adds and removes IDs cleanly', () => {
  const once = toggleIdInList([], 'chat_1');
  assert.deepEqual(once, ['chat_1']);
  const twice = toggleIdInList(once, 'chat_2');
  assert.deepEqual(twice, ['chat_1', 'chat_2']);
  const removed = toggleIdInList(twice, 'chat_1');
  assert.deepEqual(removed, ['chat_2']);
});

test('sanitizeExportFileName strips invalid filename characters', () => {
  assert.equal(sanitizeExportFileName('فريق: التصميم/الإبداعي'), 'فريق__التصميم_الإبداعي_backup.txt');
  assert.equal(sanitizeExportFileName('   '), 'wasil_chat_backup.txt');
});

test('formatChatTranscriptForExport formats text, audio, image, and reply messages', () => {
  const sampleMessages: ChatMessage[] = [
    {
      id: 'm1',
      chatId: 'c1',
      senderId: 'u1',
      senderName: 'طارق المنصور',
      senderUsername: 'tariq',
      senderAvatarUrl: '',
      type: 'text',
      text: 'مرحباً بك في تواصل',
      mediaUrl: '',
      replyToId: '',
      replyToText: '',
      replyToSenderName: '',
      createdAt: 1700000000000 as unknown as ChatMessage['createdAt'],
      updatedAt: 1700000000000 as unknown as ChatMessage['updatedAt'],
    },
    {
      id: 'm2',
      chatId: 'c1',
      senderId: 'u2',
      senderName: 'نورة',
      senderUsername: 'noura',
      senderAvatarUrl: '',
      type: 'audio',
      text: '0:08',
      mediaUrl: 'data:audio/webm;base64,abc',
      replyToId: 'm1',
      replyToText: 'مرحباً بك في تواصل',
      replyToSenderName: 'طارق المنصور',
      createdAt: 1700000060000 as unknown as ChatMessage['createdAt'],
      updatedAt: 1700000060000 as unknown as ChatMessage['updatedAt'],
    },
    {
      id: 'm3',
      chatId: 'c1',
      senderId: 'u1',
      senderName: 'طارق المنصور',
      senderUsername: 'tariq',
      senderAvatarUrl: '',
      type: 'image',
      text: '',
      mediaUrl: 'data:image/png;base64,xyz',
      replyToId: '',
      replyToText: '',
      replyToSenderName: '',
      createdAt: 1700000120000 as unknown as ChatMessage['createdAt'],
      updatedAt: 1700000120000 as unknown as ChatMessage['updatedAt'],
    },
  ];

  const transcript = formatChatTranscriptForExport('محادثة طارق', sampleMessages);
  assert.match(transcript, /نسخة محفوظة من محادثة: محادثة طارق/);
  assert.match(transcript, /عدد الرسائل: 3/);
  assert.match(transcript, /طارق المنصور: مرحباً بك في تواصل/);
  assert.match(transcript, /\[رسالة صوتية — المدة 0:08\]/);
  assert.match(transcript, /\[صورة مرفقة\]/);
});

test('createDefaultNotificationPrefs returns expected defaults', () => {
  const prefs = createDefaultNotificationPrefs();
  assert.equal(prefs.alertsEnabled, true);
  assert.equal(prefs.soundEnabled, true);
  assert.equal(prefs.browserNotificationsEnabled, false);
  assert.deepEqual(prefs.mutedChatIds, []);
  assert.deepEqual(prefs.savedChatIds, []);
  assert.deepEqual(prefs.starredMessages, []);
});
