export const SYNC_PROTOCOL_VERSION = 1;
export const MAX_MUTATIONS_PER_PUSH = 200;
export const DEFAULT_PULL_LIMIT = 200;

export type Platform =
  | 'desktop-mac'
  | 'desktop-win'
  | 'desktop-linux'
  | 'weapp'
  | 'h5'
  | 'ios'
  | 'android';

export type EntityType = 'game' | 'folder' | 'bookmark' | 'mistake_card' | 'pref' | 'kv';

export type MutationOp = 'upsert' | 'delete';

export type MutationStatus =
  | 'applied'
  | 'merged'
  | 'conflict_copied'
  | 'duplicate'
  | 'superseded'
  | 'rejected';

export type PullMode = 'full' | 'summary';

export type QrTicketStatus = 'pending' | 'scanned' | 'approved' | 'rejected' | 'expired';

export interface GamePayloadV1 {
  pgn: string;
  fingerprint: string;
  title?: string;
  source: string;
  pinned?: boolean;
  folderIds?: string[];
  tags?: string[];
  createdAt: number;
  review?: Record<string, unknown>;
  conflictOf?: string;
  ext?: Record<string, unknown>;
}

export interface FolderPayloadV1 {
  name: string;
  createdAt: number;
  parentId?: string;
  sortOrder?: number;
}

export interface BookmarkPayloadV1 {
  entityType: string;
  targetRef: string;
  fen?: string;
  title?: string;
  folder?: string;
  tags?: string[];
  note?: string;
  createdAt: number;
}

export interface MistakeReviewState {
  count?: number;
  reviewBox?: number;
  mastered?: boolean;
  lastReviewedAt?: number;
  nextReviewAt?: number;
}

export interface MistakeCardPayloadV1 {
  sourceGameId?: string;
  sourceLabel?: string;
  fen: string;
  badMoveUci: string;
  badMoveNotation?: string;
  bestMoveUci: string;
  bestMoveNotation?: string;
  lossCp?: number;
  quality?: string;
  openingTag?: string;
  comment?: string;
  createdAt: number;
  review?: MistakeReviewState;
  extra?: Record<string, unknown>;
}

export interface PrefPayloadV1 {
  key: string;
  value: unknown;
}

export interface KvPayloadV1 {
  namespace: string;
  key: string;
  value: unknown;
}

export interface Mutation {
  mutationId: string;
  entityType: EntityType;
  entityId: string;
  baseVersion: number;
  op: MutationOp;
  clientUpdatedAt: number;
  payload?: unknown;
}

export interface SyncRecord {
  entityType: EntityType;
  entityId: string;
  serverVersion: number;
  schemaVersion: number;
  deleted: boolean;
  clientUpdatedAt: number;
  deviceId: string;
  payload?: unknown;
  payloadHash?: string;
  payloadBytes?: number;
  fingerprint?: string;
}

export interface MutationResult {
  mutationId: string;
  entityType: EntityType;
  entityId: string;
  status: MutationStatus;
  serverVersion?: number;
  record?: SyncRecord;
  conflictRecord?: SyncRecord;
  existingEntityId?: string;
  droppedFields?: string[];
  errorCode?: string;
  errorDetail?: string;
}

export interface PushRequest {
  deviceId: string;
  mutations: Mutation[];
}

export interface PushResponse {
  results: MutationResult[];
  serverSeq: number;
  serverTimeMs: number;
}

export interface PullResponse {
  records: SyncRecord[];
  nextCursor: number;
  hasMore: boolean;
  serverTimeMs: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
  tokenType: string;
}

export interface UserProfile {
  userId: string;
  nickname: string;
  avatarUrl?: string;
  providers: string[];
  maskedEmail?: string | null;
  syncSeq: number;
  createdAt: number;
}

export interface DeleteAccountResponse {
  deleted?: boolean;
  deletedAt?: number;
}

export interface AuthResponse {
  user: UserProfile;
  tokens: TokenPair;
  sessionId: string;
}

export interface DeviceInfo {
  sessionId?: string;
  deviceId: string;
  deviceName: string;
  platform: Platform;
  appVersion: string;
  lastSeenAt?: number;
  isCurrent?: boolean;
}

export interface DevicesResponse {
  devices: DeviceInfo[];
}

export interface PlanFeaturesDto {
  maxSyncedGames: number;
  maxDevices: number;
  syncReview: boolean;
  cloudBookChannel: string;
  visionDaily: number;
  snapshotDays: number;
  linkAutoPlay?: boolean;
}

export interface UsageDto {
  syncedGames: number;
  activeDevices: number;
  visionUsedToday: number;
}

export interface EntitlementsResponse {
  planCode: string;
  planName: string;
  expiresAt?: number;
  referralCode?: string | null;
  features: PlanFeaturesDto;
  usage: UsageDto;
}

export interface OtpSendResponse {
  sent: boolean;
  cooldownSec: number;
  expiresInSec: number;
}

export interface RedeemResponse {
  redeemed: boolean;
  planCode: string;
  expiresAt?: number;
}

export interface QrTicketPreviewResponse {
  ticketId: string;
  status: QrTicketStatus;
  deviceName: string;
  platform: Platform;
  appVersion: string;
  expiresAt: number;
}

export interface QrTicketPollResponse {
  ticketId: string;
  status: QrTicketStatus;
  expiresAt: number;
  auth?: AuthResponse;
}

export interface MetaFeatureFlags {
  syncEnabled: boolean;
  weappLoginEnabled: boolean;
  qrWeappLoginEnabled: boolean;
  emailLoginEnabled: boolean;
  emailBindEnabled?: boolean;
  appleLoginEnabled?: boolean;
  smsLoginEnabled: boolean;
  redeemUiEnabled: boolean;
  cloudBooksEnabled: boolean;
  visionEnabled: boolean;
  loginNudgesEnabled: boolean;
  billingEnabled?: boolean;
}

export type BillingChannel = 'alipay' | 'wechat';
export type BillingOrderStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'paid'
  | 'expired'
  | 'rejected'
  | 'refunded';

export interface BillingSkuDto {
  code: string;
  name: string;
  description: string;
  planCode: string;
  durationDays?: number | null;
  priceCents: number;
  originalPriceCents?: number | null;
  badge?: string | null;
  recommended: boolean;
  includesLinkAutoPlay: boolean;
}

export interface BillingSkusResponse {
  skus: BillingSkuDto[];
  channels: BillingChannel[];
}

export interface CreateBillingOrderRequest {
  skuCode: string;
  channel: BillingChannel;
  returnUrl?: string;
}

export interface BillingOrderDto {
  orderId: string;
  outTradeNo: string;
  skuCode: string;
  skuName: string;
  planCode: string;
  durationDays?: number | null;
  amountCents: number;
  amountYuan: string;
  channel: BillingChannel;
  status: BillingOrderStatus;
  remarkCode?: string | null;
  qrImageUrl?: string | null;
  cashierUrl?: string | null;
  expiresAt: number;
  paidAt?: number | null;
  createdAt: number;
}

export interface MarkPaidResponse {
  orderId: string;
  status: BillingOrderStatus;
  message: string;
}

export type MessageCategory = 'system' | 'membership' | 'promo' | 'content';
export type MessageSource = 'direct' | 'campaign';
export type MessageActionType = 'none' | 'open_upgrade' | 'open_url' | 'open_sync';

export interface InboxMessageDto {
  id: string;
  source: MessageSource;
  category: MessageCategory;
  title: string;
  body: string;
  actionType: MessageActionType;
  actionLabel?: string | null;
  actionTarget?: string | null;
  read: boolean;
  createdAt: number;
}

export interface InboxListResponse {
  messages: InboxMessageDto[];
  unreadCount: number;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export interface MetaResponse {
  service: string;
  apiVersion: string;
  protocolVersion: number;
  loginMethods: string[];
  minClientVersions: {
    desktop: string;
    weapp: string;
    h5: string;
  };
  features: MetaFeatureFlags;
  serverTimeMs: number;
  weappSubscribeTemplates?: {
    dailyTrain?: string;
    challenge?: string;
    account?: string;
  };
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail?: string;
  requestId?: string;
}

export interface CloudDailyPuzzleDto {
  id: string;
  puzzleDate: string;
  title: string;
  category: string;
  difficulty: string;
  stars: number;
  fen: string;
  sideToMove: 'red' | 'black' | string;
  solutionIccs: string[];
  hint: string;
  sourceLabel: string;
  version: number;
  updatedAt: number;
}

export interface CloudDailyPuzzleResponseDto {
  puzzle: CloudDailyPuzzleDto;
}

export interface CloudContentPackSummaryDto {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  tier: 'free' | 'member' | string;
  version: number;
  tags: string[];
  gameCount: number;
  publishedAt?: number | null;
  updatedAt: number;
  entitled: boolean;
}

export interface CloudContentPackListDto {
  packs: CloudContentPackSummaryDto[];
  latestVersion: number;
  serverTimeMs: number;
}

export interface CloudContentPackGameDto {
  id: string;
  sortOrder: number;
  title: string;
  redPlayer: string;
  blackPlayer: string;
  event: string;
  gameDate: string;
  result: string;
  openingTag: string;
  startFen: string;
  movesUci: string;
  pgn: string;
  fingerprint: string;
  tags: string[];
  notes: string;
}

export interface CloudContentPackGamesResponseDto {
  pack: CloudContentPackSummaryDto;
  games: CloudContentPackGameDto[];
}
