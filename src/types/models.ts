export type NavTab = 'chats' | 'calls' | 'statuses' | 'groups' | 'communities';

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string;
  bannerUrl: string;
  bannerColor: string;
  statusText: string;
  isOnline: boolean;
  lastSeen: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UsernameRecord {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  bannerUrl: string;
  bio: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChatRoom {
  id: string;
  type: 'direct' | 'group';
  name: string;
  description: string;
  avatarUrl: string;
  bannerUrl: string;
  communityId: string;
  createdBy: string;
  participantIds: string[];
  memberCount: number;
  lastMessageText: string;
  lastMessageSenderName: string;
  lastMessageAt: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ChatMember {
  uid: string;
  chatId: string;
  role: 'admin' | 'member';
  displayName: string;
  username: string;
  avatarUrl: string;
  joinedAt: unknown;
  updatedAt: unknown;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  senderUsername: string;
  senderAvatarUrl: string;
  type: 'text' | 'image' | 'audio' | 'status_reply';
  text: string;
  mediaUrl: string;
  replyToId: string;
  replyToText: string;
  replyToSenderName: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface MessageReaction {
  userId: string;
  emoji: string;
  updatedAt: unknown;
}

export interface Community {
  id: string;
  name: string;
  description: string;
  avatarUrl: string;
  bannerUrl: string;
  ownerId: string;
  isPublic: boolean;
  memberCount: number;
  linkedChatIds: string[];
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CommunityMember {
  uid: string;
  communityId: string;
  role: 'owner' | 'admin' | 'member';
  displayName: string;
  username: string;
  avatarUrl: string;
  joinedAt: unknown;
}

export interface CommunityAnnouncement {
  id: string;
  communityId: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  createdAt: unknown;
}

export interface StatusStory {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string;
  type: 'text' | 'image';
  text: string;
  mediaUrl: string;
  bgColor: string;
  visibility: 'public' | 'contacts';
  viewCount: number;
  expiresAt: unknown;
  createdAt: unknown;
}

export interface StatusView {
  viewerId: string;
  viewerName: string;
  viewerUsername: string;
  viewedAt: unknown;
}

export type CallType = 'audio' | 'video';
export type CallStatus = 'ringing' | 'answered' | 'ended' | 'rejected' | 'missed';

export interface CallSession {
  id: string;
  chatId: string;
  type: CallType;
  status: CallStatus;
  callerId: string;
  callerName: string;
  callerAvatarUrl: string;
  calleeId: string;
  calleeName: string;
  calleeAvatarUrl: string;
  participantIds: string[];
  offer: string;
  answer: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface CallCandidate {
  id: string;
  senderId: string;
  candidate: string;
  createdAt: unknown;
}
