import {
  LayoutGrid,
  User as UserIcon,
  Users,
  GalleryHorizontal,
  Clock,
  MessageCircle,
  SmilePlus,
  MessagesSquare,
  ChartLine,
  Bell,
  FileCheckCorner,
} from "@lucide/svelte";

export const TABS = [
  {
    id: "overview",
    label: "Overview",
    icon: LayoutGrid,
  },
  {
    id: "user",
    label: "User Info",
    icon: UserIcon,
  },
  {
    id: "friends",
    label: "Friends & Requests",
    icon: Users,
  },
  {
    id: "posts",
    label: "Posts",
    icon: GalleryHorizontal,
  },
  {
    id: "memories",
    label: "Memories",
    icon: Clock,
  },
  {
    id: "comments",
    label: "Comments",
    icon: MessageCircle,
  },
  {
    id: "realmojis",
    label: "Realmojis",
    icon: SmilePlus,
  },
  {
    id: "conversations",
    label: "Conversations",
    icon: MessagesSquare,
  },
  {
    id: "analytics",
    label: "Analytics Events",
    icon: ChartLine,
  },
  {
    id: "settings",
    label: "Push Notifications",
    icon: Bell,
  },
  {
    id: "terms",
    label: "Terms & Consents",
    icon: FileCheckCorner,
  },
] as const;

export type TabId = (typeof TABS)[number]["id"];

export function isValidTabId(value: string): value is TabId {
  return TABS.some(({ id }) => id === value);
}
