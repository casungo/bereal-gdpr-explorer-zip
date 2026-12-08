import type { AnalyticsEvent, Media, PushSettings } from "../types";

export interface ValidatedValue<T> {
  value: T;
  discardedRecords?: boolean;
}

export interface RawUser {
  id?: string | null;
  uid?: string | null;
  username: string;
  fullname: string;
  createdAt?: string | null;
  profilePicture?: {
    path: string;
    bucket: string;
    height: string;
    width: string;
  } | null;
  platform?: "android" | "ios" | null;
  deviceId?: string | null;
  biography?: string | null;
  location?: string | null;
  birthdate?: {
    year: number;
    month: number;
    day: number;
  } | null;
  phoneNumber?: string | null;
  clientVersion?: string | null;
  timezone?: string | null;
  language?: string | null;
  countryCode?: string | null;
  region?: string | null;
}

export interface RawFriend {
  friendUsername: string;
  friendFullname: string;
  createdAt: string;
}

export interface RawFriendRequest {
  fromUserId?: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface RawPost {
  id?: string | null;
  primary: Media;
  secondary: Media;
  retakeCounter?: number | null;
  visibility?: string[] | null;
  takenAt: string;
  lateInSeconds?: number | null;
  caption?: string | null;
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  btsMedia?: Media | null;
}

export interface RawMemory {
  id?: string | null;
  frontImage: Media;
  backImage: Media;
  isLate: boolean;
  date: string;
  takenTime: string;
  berealMoment: string;
  caption?: string | null;
  location?: {
    latitude: number;
    longitude: number;
  } | null;
  btsMedia?: Media | null;
  music?: {
    track: string;
    artist: string;
    openUrl?: string | null;
    artwork?: string | null;
    providerId?: string | null;
    isrc?: string | null;
    visibility?: string | null;
    audioType?: string | null;
    provider?: string | null;
  } | null;
}

export interface RawComment {
  id?: string | null;
  author?: { id: string; username: string } | string | null;
  creationDate?: string | null;
  createdAt?: string | null;
  postId: string;
  content: string;
}

export interface RawRealmoji {
  id?: string | null;
  createdAt: string;
  emoji: string;
  media?: {
    bucket: string;
    height: number;
    width: number;
    path: string;
    mediaType: string;
  } | null;
  isEnabled?: boolean | null;
  userId?: string | null;
  username?: string | null;
}

export interface RawPushToken {
  token?: string | null;
  deviceId?: string | null;
  platform?: "ios" | "android" | null;
  clientVersion?: string | null;
  language?: string | null;
  region?: string | null;
  timezone?: string | null;
}

export interface RawTerm {
  code: string;
  status: string;
  version?: number | null;
  termUrl: string;
  signedAt?: string | null;
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isDateString(value: unknown): value is string {
  return isString(value) && !Number.isNaN(Date.parse(value));
}

function optionalField(
  record: UnknownRecord,
  key: string,
  validate: (value: unknown) => boolean,
): boolean {
  return record[key] == null || validate(record[key]);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

function isLocation(value: unknown): boolean {
  return (
    isRecord(value) && isNumber(value.latitude) && isNumber(value.longitude)
  );
}

function isBirthdate(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !isNumber(value.year) ||
    !isNumber(value.month) ||
    !isNumber(value.day) ||
    !Number.isInteger(value.year) ||
    !Number.isInteger(value.month) ||
    !Number.isInteger(value.day)
  ) {
    return false;
  }
  const date = new Date(Date.UTC(value.year, value.month - 1, value.day));
  return (
    date.getUTCFullYear() === value.year &&
    date.getUTCMonth() === value.month - 1 &&
    date.getUTCDate() === value.day
  );
}

function isRawMedia(value: unknown): boolean {
  return (
    isRecord(value) &&
    isString(value.path) &&
    isString(value.bucket) &&
    isNumber(value.height) &&
    isNumber(value.width) &&
    (value.mediaType === "image" || value.mediaType === "video") &&
    isString(value.mimeType)
  );
}

export function validateRecordArray<T>(
  value: unknown,
  validate: (record: unknown) => record is T,
): ValidatedValue<T[]> | null {
  if (!Array.isArray(value)) return null;
  const records = value.filter(validate);
  if (value.length > 0 && records.length === 0) return null;
  return { value: records, discardedRecords: records.length !== value.length };
}

export function isRawUser(value: unknown): value is RawUser {
  return (
    isRecord(value) &&
    isString(value.username) &&
    isString(value.fullname) &&
    optionalField(value, "id", isString) &&
    optionalField(value, "uid", isString) &&
    optionalField(value, "createdAt", isDateString) &&
    optionalField(
      value,
      "profilePicture",
      (profile) =>
        isRecord(profile) &&
        isString(profile.path) &&
        isString(profile.bucket) &&
        isString(profile.height) &&
        isString(profile.width),
    ) &&
    optionalField(
      value,
      "platform",
      (platform) => platform === "android" || platform === "ios",
    ) &&
    optionalField(value, "deviceId", isString) &&
    optionalField(value, "biography", isString) &&
    optionalField(value, "location", isString) &&
    optionalField(value, "birthdate", isBirthdate) &&
    optionalField(value, "phoneNumber", isString) &&
    optionalField(value, "clientVersion", isString) &&
    optionalField(value, "timezone", isString) &&
    optionalField(value, "language", isString) &&
    optionalField(value, "countryCode", isString) &&
    optionalField(value, "region", isString)
  );
}

export function isRawFriend(value: unknown): value is RawFriend {
  return (
    isRecord(value) &&
    isString(value.friendUsername) &&
    isString(value.friendFullname) &&
    isDateString(value.createdAt)
  );
}

export function isRawFriendRequest(value: unknown): value is RawFriendRequest {
  return (
    isRecord(value) &&
    optionalField(value, "fromUserId", isString) &&
    isString(value.status) &&
    isDateString(value.createdAt) &&
    isDateString(value.updatedAt)
  );
}

export function isRawPost(value: unknown): value is RawPost {
  return (
    isRecord(value) &&
    optionalField(value, "id", isString) &&
    isRawMedia(value.primary) &&
    isRawMedia(value.secondary) &&
    optionalField(value, "retakeCounter", isNumber) &&
    optionalField(value, "visibility", isStringArray) &&
    isDateString(value.takenAt) &&
    optionalField(value, "lateInSeconds", isNumber) &&
    optionalField(value, "caption", isString) &&
    optionalField(value, "location", isLocation) &&
    optionalField(value, "btsMedia", isRawMedia)
  );
}

export function isRawMemory(value: unknown): value is RawMemory {
  return (
    isRecord(value) &&
    optionalField(value, "id", isString) &&
    isRawMedia(value.frontImage) &&
    isRawMedia(value.backImage) &&
    isBoolean(value.isLate) &&
    isDateString(value.date) &&
    isDateString(value.takenTime) &&
    isDateString(value.berealMoment) &&
    optionalField(value, "caption", isString) &&
    optionalField(value, "location", isLocation) &&
    optionalField(value, "btsMedia", isRawMedia) &&
    optionalField(
      value,
      "music",
      (music) =>
        isRecord(music) &&
        isString(music.track) &&
        isString(music.artist) &&
        [
          "openUrl",
          "artwork",
          "providerId",
          "isrc",
          "visibility",
          "audioType",
          "provider",
        ].every((key) => optionalField(music, key, isString)),
    )
  );
}

export function isRawComment(value: unknown): value is RawComment {
  return (
    isRecord(value) &&
    isString(value.postId) &&
    isString(value.content) &&
    optionalField(value, "id", isString) &&
    optionalField(
      value,
      "author",
      (author) => isString(author) || isChatParticipant(author),
    ) &&
    optionalField(value, "creationDate", isDateString) &&
    optionalField(value, "createdAt", isDateString)
  );
}

export function isRawRealmoji(value: unknown): value is RawRealmoji {
  return (
    isRecord(value) &&
    optionalField(value, "id", isString) &&
    isDateString(value.createdAt) &&
    isString(value.emoji) &&
    optionalField(
      value,
      "media",
      (media) =>
        isRecord(media) &&
        isString(media.bucket) &&
        isNumber(media.height) &&
        isNumber(media.width) &&
        isString(media.path) &&
        isString(media.mediaType),
    ) &&
    optionalField(value, "isEnabled", isBoolean) &&
    optionalField(value, "userId", isString) &&
    optionalField(value, "username", isString)
  );
}

export function isRawPushToken(value: unknown): value is RawPushToken {
  return (
    isRecord(value) &&
    optionalField(value, "token", isString) &&
    optionalField(value, "deviceId", isString) &&
    optionalField(
      value,
      "platform",
      (platform) => platform === "ios" || platform === "android",
    ) &&
    optionalField(value, "clientVersion", isString) &&
    optionalField(value, "language", isString) &&
    optionalField(value, "region", isString) &&
    optionalField(value, "timezone", isString)
  );
}

export function isRawTerm(value: unknown): value is RawTerm {
  return (
    isRecord(value) &&
    isString(value.code) &&
    isString(value.status) &&
    optionalField(value, "version", isNumber) &&
    isString(value.termUrl) &&
    optionalField(value, "signedAt", isDateString)
  );
}

export function validatePushSettings(
  value: unknown,
): ValidatedValue<PushSettings> | null {
  return isRecord(value) && Object.values(value).every(isBoolean)
    ? { value: value as PushSettings }
    : null;
}

export type RawAnalyticsEvent = {
  [Field in keyof AnalyticsEvent]: Field extends "event_type" | "event_time"
    ? AnalyticsEvent[Field]
    : AnalyticsEvent[Field] | null;
};

export function isAnalyticsEvent(value: unknown): value is RawAnalyticsEvent {
  if (
    !isRecord(value) ||
    !isString(value.event_type) ||
    !isNumber(value.event_time)
  ) {
    return false;
  }
  for (const key of ["event_id", "client_event_time", "client_upload_time"]) {
    if (!optionalField(value, key, isNumber)) return false;
  }
  for (const key of [
    "user_id",
    "city",
    "country",
    "region",
    "device_type",
    "device_family",
    "device_id",
    "ip_address",
    "language",
    "platform",
    "version_name",
    "os_name",
  ]) {
    if (!optionalField(value, key, isString)) return false;
  }
  return optionalField(
    value,
    "user_properties",
    (properties) =>
      isRecord(properties) &&
      ["gender", "birthdayDate", "buildNumber", "countryCode"].every((key) =>
        optionalField(
          properties,
          key,
          (field) => field === null || isString(field),
        ),
      ),
  );
}

export interface RawChatMessage {
  id?: string | null;
  userId: string;
  message: string;
  createdAt: string;
  media?: {
    path: string;
    width: number;
    height: number;
    mediaType?: "image" | "video" | null;
  } | null;
}

export interface RawChatLog {
  participants?: { id: string; username: string }[];
  messages: RawChatMessage[];
}

function isChatParticipant(
  value: unknown,
): value is { id: string; username: string } {
  return isRecord(value) && isString(value.id) && isString(value.username);
}

export function validateChatLog(
  value: unknown,
): ValidatedValue<RawChatLog> | null {
  if (!isRecord(value) || !Array.isArray(value.messages)) return null;
  if (
    !optionalField(
      value,
      "participants",
      (participants) =>
        Array.isArray(participants) && participants.every(isChatParticipant),
    )
  ) {
    return null;
  }
  const messages = value.messages.filter(
    (message): message is RawChatMessage =>
      isRecord(message) &&
      optionalField(message, "id", isString) &&
      isString(message.userId) &&
      isString(message.message) &&
      isDateString(message.createdAt) &&
      optionalField(
        message,
        "media",
        (media) =>
          isRecord(media) &&
          isString(media.path) &&
          isNumber(media.width) &&
          isNumber(media.height) &&
          optionalField(
            media,
            "mediaType",
            (type) => type === "image" || type === "video",
          ),
      ),
  );
  return {
    value: {
      participants: Array.isArray(value.participants)
        ? value.participants.filter(isChatParticipant)
        : undefined,
      messages,
    },
    discardedRecords: messages.length !== value.messages.length,
  };
}
