import type {
  AnalyticsEvent,
  BeRealData,
  ChatMessage,
  Conversation,
  Media,
} from "../types";
import { normalizePath } from "./paths";
import type {
  RawAnalyticsEvent,
  RawChatLog,
  RawComment,
  RawFriend,
  RawFriendRequest,
  RawMemory,
  RawPost,
  RawPushToken,
  RawRealmoji,
  RawTerm,
  RawUser,
} from "./validators";

function mapMedia(media: Media): Media {
  return { ...media, path: normalizePath(media.path) };
}

export function mapExport(
  data: BeRealData,
  {
    userRaw,
    friendsRaw,
    friendRequestsRaw,
    postsRaw,
    memoriesRaw,
    commentsRaw,
    realmojisRaw,
    pushSettings,
    pushTokensRaw,
    termsRaw,
  }: {
    userRaw?: RawUser;
    friendsRaw?: RawFriend[];
    friendRequestsRaw?: RawFriendRequest[];
    postsRaw?: RawPost[];
    memoriesRaw?: RawMemory[];
    commentsRaw?: RawComment[];
    realmojisRaw?: RawRealmoji[];
    pushSettings?: BeRealData["pushSettings"];
    pushTokensRaw?: RawPushToken[];
    termsRaw?: RawTerm[];
  },
): void {
  if (userRaw) {
    data.user = {
      id: userRaw.id || (userRaw.uid ?? undefined),
      username: userRaw.username,
      fullname: userRaw.fullname,
      createdAt: userRaw.createdAt ?? undefined,
      profilePicture: userRaw.profilePicture
        ? {
            ...userRaw.profilePicture,
            path: normalizePath(userRaw.profilePicture.path),
          }
        : undefined,
      device:
        userRaw.platform === "android"
          ? "Android"
          : userRaw.platform === "ios"
            ? "iOS"
            : undefined,
      deviceId: userRaw.deviceId ?? undefined,
      biography: userRaw.biography ?? undefined,
      location: userRaw.location ?? undefined,
      birthdate: userRaw.birthdate ?? undefined,
      phoneNumber: userRaw.phoneNumber ?? undefined,
      clientVersion: userRaw.clientVersion ?? undefined,
      timezone: userRaw.timezone ?? undefined,
      language: userRaw.language ?? undefined,
      countryCode: userRaw.countryCode ?? undefined,
      region: userRaw.region ?? undefined,
      platform:
        userRaw.platform === "android"
          ? 2
          : userRaw.platform === "ios"
            ? 1
            : undefined,
      creationDate: userRaw.createdAt ?? undefined,
    };
  }

  if (friendsRaw) {
    data.friends = friendsRaw.map((f, i) => ({
      id: f.friendUsername || `friend-${i}`,
      username: f.friendUsername,
      fullname: f.friendFullname,
      status: "friends",
      friendshipDate: f.createdAt,
    }));
  }

  if (friendRequestsRaw) {
    data.friendRequests = friendRequestsRaw.map((fr, i) => ({
      id: fr.fromUserId ? `${fr.fromUserId}-${fr.createdAt}` : `fr-${i}`,
      fromUserId: fr.fromUserId ?? undefined,
      status: fr.status,
      createdAt: fr.createdAt,
      updatedAt: fr.updatedAt,
    }));
  }

  if (postsRaw) {
    data.posts = postsRaw.map((p, i) => ({
      id: p.id || `post-${i}`,
      primary: mapMedia(p.primary),
      secondary: mapMedia(p.secondary),
      retakeCounter: p.retakeCounter ?? undefined,
      visibility: p.visibility ?? undefined,
      takenAt: p.takenAt,
      caption: p.caption ?? undefined,
      location: p.location ?? undefined,
      btsMedia: p.btsMedia ? mapMedia(p.btsMedia) : undefined,

      video: p.btsMedia ? mapMedia(p.btsMedia) : undefined,
      isMemory: false,
      lateInSeconds: p.lateInSeconds ?? undefined,
      creationDate: p.takenAt,
    }));
  }

  if (memoriesRaw) {
    data.memories = memoriesRaw.map((m, i) => ({
      id: m.id || `memory-${i}`,
      frontImage: mapMedia(m.frontImage),
      backImage: mapMedia(m.backImage),
      isLate: m.isLate,
      date: m.date,
      takenTime: m.takenTime,
      berealMoment: m.berealMoment,
      caption: m.caption ?? undefined,
      location: m.location ?? undefined,
      btsMedia: m.btsMedia ? mapMedia(m.btsMedia) : undefined,
      music: m.music ? omitNullFields(m.music) : undefined,

      primary: mapMedia(m.frontImage),
      secondary: mapMedia(m.backImage),
      video: m.btsMedia ? mapMedia(m.btsMedia) : undefined,
      takenAt: m.takenTime,
      creationDate: m.date,
      lateInSeconds: memoryDelay(m),
      isMemory: true,
    }));
  }

  if (commentsRaw) {
    data.comments = commentsRaw.map((c, i) => ({
      id: c.id ?? `comment-${i}`,
      author:
        typeof c.author === "string"
          ? { username: c.author }
          : (c.author ?? undefined),
      creationDate: c.creationDate ?? c.createdAt ?? undefined,
      postId: c.postId,
      text: c.content,
    }));
  }

  if (realmojisRaw) {
    data.realmojis = realmojisRaw.map((r, i) => ({
      id: r.id || `realmoji-${i}`,
      createdAt: r.createdAt,
      emoji: r.emoji,
      media: r.media
        ? {
            ...r.media,
            path: normalizePath(r.media.path),
          }
        : undefined,
      isEnabled: r.isEnabled ?? undefined,

      creationDate: r.createdAt,
      authorId: r.userId ?? undefined,
      username: r.username ?? undefined,
    }));
  }

  data.pushSettings = pushSettings;
  if (pushTokensRaw) {
    data.pushTokens = pushTokensRaw.map((t) => ({
      token: t.token ?? t.deviceId ?? undefined,
      os:
        t.platform === "ios"
          ? "iOS"
          : t.platform === "android"
            ? "Android"
            : undefined,
      clientVersion: t.clientVersion ?? undefined,
      language: t.language ?? undefined,
      region: t.region ?? undefined,
      timezone: t.timezone ?? undefined,
    }));
  }

  if (termsRaw) {
    data.terms = termsRaw.map((t) => ({
      code: t.code,
      status: t.status,
      version: t.version ?? undefined,
      termUrl: t.termUrl,
      signedAt: t.signedAt ?? undefined,

      url: t.termUrl,
      date: t.signedAt ?? undefined,
    }));
  }
}

function memoryDelay(memory: RawMemory): number | undefined {
  const delay =
    (Date.parse(memory.takenTime) - Date.parse(memory.berealMoment)) / 1000;
  return Number.isFinite(delay) && (memory.isLate || delay > 0)
    ? delay
    : undefined;
}

function omitNullFields<T extends object>(
  record: T,
): {
  [Field in keyof T]: Exclude<T[Field], null>;
} {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== null),
  ) as { [Field in keyof T]: Exclude<T[Field], null> };
}

export function mapAnalyticsEvent(raw: RawAnalyticsEvent): AnalyticsEvent {
  const event = omitNullFields(raw);
  if (event.user_properties) {
    event.user_properties = omitNullFields(event.user_properties);
  }
  return event;
}

export function mapConversation(
  conversationId: string,
  chatLog: RawChatLog,
): Conversation {
  const messages: ChatMessage[] = chatLog.messages
    .map((m, i) => ({
      id: m.id || `${conversationId}-msg-${i}`,
      senderId: m.userId,
      content: m.message,
      creationDate: m.createdAt,
      media: m.media
        ? {
            width: m.media.width,
            height: m.media.height,
            path: normalizePath(m.media.path),
            type:
              m.media.mediaType ||
              (m.media.path.endsWith("mp4") ? "video" : "image"),
          }
        : undefined,
    }))
    .sort(
      (a, b) =>
        new Date(a.creationDate).getTime() - new Date(b.creationDate).getTime(),
    );

  return {
    id: conversationId,
    participants: chatLog.participants || [],
    messages,
  };
}
