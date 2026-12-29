<script lang="ts">
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import type { ChatMessage, Conversation, MediaMap, User } from "@/lib/types";
  import { ArrowLeft, Download, MessageCircle, Search } from "@lucide/svelte";
  import { format, formatDistanceToNow, isSameDay, isValid } from "date-fns";

  type Participant = {
    id: string;
    username: string;
  };

  interface Props {
    conversations?: Conversation[];
    user?: User;
    media: MediaMap;
  }

  let { conversations = [], user, media }: Props = $props();

  let selectedConversationId = $state<string | null>(null);
  let searchQuery = $state("");
  let messageList = $state<HTMLDivElement>();
  let exportMenu = $state<HTMLDetailsElement>();
  let imageDialog = $state<HTMLDialogElement>();
  let sharedImage = $state<{ url: string; filename: string }>();

  const normalizedSearch = $derived(searchQuery.trim().toLowerCase());

  const visibleConversations = $derived(
    conversations.filter((conversation) => {
      if (!normalizedSearch) return true;

      return (
        conversation.id.toLowerCase().includes(normalizedSearch) ||
        conversation.participants.some(({ username }) =>
          username.toLowerCase().includes(normalizedSearch),
        ) ||
        conversation.messages.some((message) =>
          matchesMessage(message, normalizedSearch),
        )
      );
    }),
  );

  const activeConversationId = $derived(
    selectedConversationId ?? visibleConversations[0]?.id ?? null,
  );

  const selectedConversation = $derived(
    visibleConversations.find(
      (conversation) => conversation.id === activeConversationId,
    ),
  );

  const matchingMessages = $derived(
    normalizedSearch
      ? (selectedConversation?.messages.filter((message) =>
          matchesMessage(message, normalizedSearch),
        ).length ?? 0)
      : 0,
  );

  $effect(() => {
    const conversationId = selectedConversationId ?? activeConversationId;
    if (conversationId && messageList) {
      messageList.scrollTop = messageList.scrollHeight;
    }
  });

  $effect(() => {
    if (
      selectedConversationId &&
      !visibleConversations.some(
        (conversation) => conversation.id === selectedConversationId,
      )
    ) {
      selectedConversationId = null;
    }
  });

  function matchesMessage(message: ChatMessage, query: string) {
    return (
      message.content.toLowerCase().includes(query) ||
      message.creationDate.toLowerCase().includes(query)
    );
  }

  function openSharedImage(url: string, path: string) {
    sharedImage = { url, filename: path.split("/").pop() || "shared-image" };
    imageDialog?.showModal();
  }

  function exportChat(conversation: Conversation, extension: "txt" | "json") {
    const participants = new Map(
      conversation.participants.map(({ id, username }) => [id, username]),
    );
    const content =
      extension === "json"
        ? JSON.stringify(conversation, null, 2)
        : [
            `Chat ${conversation.id}`,
            `Participants: ${conversation.participants.map(({ username }) => username).join(", ")}`,
            "",
            ...conversation.messages.map((message) => {
              const sender =
                participants.get(message.senderId) ?? message.senderId;
              const attachment = message.media
                ? ` [${message.media.type}: ${message.media.path}]`
                : "";
              return `[${message.creationDate}] ${sender}: ${message.content}${attachment}`;
            }),
          ].join("\n");
    const type =
      extension === "json" ? "application/json" : "text/plain;charset=utf-8";
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `chat-${conversation.id.replace(/[^a-zA-Z0-9_-]/g, "_")}.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    if (exportMenu) exportMenu.open = false;
  }

  function selectConversation(id: string) {
    selectedConversationId = id;
  }

  function showConversationList() {
    selectedConversationId = null;
  }

  function getOtherParticipant(
    conversation: Conversation,
  ): Participant | undefined {
    return (
      conversation.participants.find(
        (participant) => participant.id !== user?.id,
      ) ?? conversation.participants[0]
    );
  }

  function getInitials(username?: string): string {
    return (username || "?").slice(0, 2).toUpperCase();
  }

  function messageDate(date: string, fallback = ""): string {
    const parsedDate = new Date(date);
    if (!isValid(parsedDate)) return fallback;
    return format(parsedDate, "MMMM d, yyyy");
  }

  function relativeMessageDate(date: string): string {
    const parsedDate = new Date(date);
    if (!isValid(parsedDate)) return "";
    return formatDistanceToNow(parsedDate, { addSuffix: true });
  }

  function messageTime(date: string): string {
    const parsedDate = new Date(date);
    if (!isValid(parsedDate)) return "";
    return format(parsedDate, "p");
  }
</script>

{#if !conversations || conversations.length === 0}
  <EmptyState
    icon={MessageCircle}
    title="No conversations found"
    description="This export does not include conversation data."
  />
{:else}
  <div
    class="grid min-h-[32rem] gap-4 lg:h-[calc(100vh-8.5rem)] lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)] lg:overflow-hidden"
  >
    <section
      class="{selectedConversationId
        ? 'hidden lg:flex'
        : 'flex'} min-h-0 flex-col overflow-hidden rounded-lg border border-base-300 bg-base-100 shadow-sm"
    >
      <div class="space-y-3 border-b border-base-300 p-4">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-lg font-semibold">Chats</h2>
          <span class="badge badge-outline badge-primary">
            {visibleConversations.length} / {conversations.length}
          </span>
        </div>
        <label class="input input-bordered input-sm flex items-center gap-2">
          <Search class="h-4 w-4 shrink-0 opacity-60" />
          <input
            class="min-w-0 grow"
            type="search"
            placeholder="Search chats"
            aria-label="Search chats"
            bind:value={searchQuery}
          />
        </label>
      </div>

      {#if visibleConversations.length === 0}
        <div class="p-4">
          <EmptyState
            icon={Search}
            title="No chats match this search"
            description="Try a different username, message, date, or chat ID."
          />
        </div>
      {:else}
        <div class="min-h-0 flex-1 overflow-y-auto">
          {#each visibleConversations as conversation (conversation.id)}
            {@const otherParticipant = getOtherParticipant(conversation)}
            {@const lastMessage = conversation.messages.at(-1)}
            {@const isSelected = activeConversationId === conversation.id}
            <button
              class="flex w-full items-center gap-3 border-b border-base-300 p-3 text-left transition hover:bg-base-200 focus:bg-base-200 focus:outline-none {isSelected
                ? 'bg-base-200'
                : ''}"
              onclick={() => selectConversation(conversation.id)}
            >
              <div class="avatar placeholder shrink-0">
                <div
                  class="h-11 w-11 rounded-full bg-neutral text-neutral-content"
                >
                  <span class="text-sm">
                    {getInitials(otherParticipant?.username)}
                  </span>
                </div>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-baseline justify-between gap-3">
                  <p class="truncate font-semibold">
                    @{otherParticipant?.username || "Unknown"}
                  </p>
                  {#if lastMessage}
                    <span class="shrink-0 text-xs text-base-content/50">
                      {relativeMessageDate(lastMessage.creationDate)}
                    </span>
                  {/if}
                </div>
                <p class="truncate text-sm text-base-content/70">
                  {lastMessage?.content ||
                    (lastMessage?.media ? "Shared media" : "No messages")}
                </p>
              </div>
            </button>
          {/each}
        </div>
      {/if}
    </section>

    <section
      class="{selectedConversationId
        ? 'flex'
        : 'hidden lg:flex'} h-[calc(100dvh-8.5rem)] min-h-[32rem] lg:h-auto flex-col overflow-hidden rounded-lg border border-base-300 bg-base-100 shadow-sm lg:min-h-0"
    >
      {#if selectedConversation}
        {@const selectedParticipant = getOtherParticipant(selectedConversation)}
        <header
          class="flex flex-wrap items-center gap-3 border-b border-base-300 p-4"
        >
          <button
            class="btn btn-ghost btn-sm btn-circle lg:hidden"
            onclick={showConversationList}
            aria-label="Back to conversations"
          >
            <ArrowLeft class="h-4 w-4" />
          </button>
          <div class="avatar placeholder shrink-0">
            <div class="h-10 w-10 rounded-full bg-neutral text-neutral-content">
              <span class="text-sm">
                {getInitials(selectedParticipant?.username)}
              </span>
            </div>
          </div>
          <div class="min-w-0 flex-1">
            <h2 class="truncate text-base font-semibold">
              @{selectedParticipant?.username || "Unknown"}
            </h2>
            <p class="text-sm text-base-content/60">
              {selectedConversation.messages.length} messages
            </p>
          </div>
          {#if normalizedSearch}
            <span class="badge badge-outline badge-sm" aria-live="polite">
              {matchingMessages}
              {matchingMessages === 1 ? "message match" : "message matches"}
            </span>
          {/if}
          <details class="dropdown dropdown-end" bind:this={exportMenu}>
            <summary class="btn btn-outline btn-sm">
              <Download class="size-4" />
              Export chat
            </summary>
            <ul
              class="menu dropdown-content z-10 mt-2 w-36 rounded-box border border-base-300 bg-base-100 p-1 shadow"
            >
              <li>
                <button onclick={() => exportChat(selectedConversation, "txt")}>
                  Text (.txt)
                </button>
              </li>
              <li>
                <button
                  onclick={() => exportChat(selectedConversation, "json")}
                >
                  JSON (.json)
                </button>
              </li>
            </ul>
          </details>
        </header>

        <div
          bind:this={messageList}
          class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4"
        >
          <div class="space-y-4">
            {#each selectedConversation.messages as message, index (message.id)}
              {@const isMe = message.senderId === user?.id}
              {@const prevMessage = selectedConversation.messages[index - 1]}
              {@const currentDate = new Date(message.creationDate)}
              {@const previousDate = prevMessage
                ? new Date(prevMessage.creationDate)
                : null}
              {@const showDate =
                !prevMessage ||
                !previousDate ||
                !isValid(currentDate) ||
                !isValid(previousDate) ||
                !isSameDay(currentDate, previousDate)}
              {@const mediaUrl = message.media
                ? media[message.media.path]
                : null}

              {@const isMatch =
                normalizedSearch && matchesMessage(message, normalizedSearch)}

              {#if message.content || mediaUrl}
                <div>
                  {#if showDate}
                    <div class="my-4 text-center text-xs text-base-content/50">
                      {messageDate(message.creationDate)}
                    </div>
                  {/if}
                  <div
                    class="flex items-end gap-2"
                    class:justify-end={isMe}
                    class:justify-start={!isMe}
                  >
                    {#if !isMe}
                      <div class="avatar placeholder hidden shrink-0 sm:block">
                        <div
                          class="h-7 w-7 rounded-full bg-neutral text-neutral-content"
                        >
                          <span class="text-xs">
                            {getInitials(
                              selectedConversation.participants.find(
                                (participant) =>
                                  participant.id === message.senderId,
                              )?.username,
                            ).slice(0, 1)}
                          </span>
                        </div>
                      </div>
                    {/if}
                    <div
                      class="max-w-[min(82vw,34rem)] rounded-2xl p-3 text-sm shadow-sm"
                      class:ring-2={isMatch}
                      class:ring-accent={isMatch}
                      class:bg-primary={isMe}
                      class:text-primary-content={isMe}
                      class:rounded-br-none={isMe}
                      class:bg-base-200={!isMe}
                      class:rounded-bl-none={!isMe}
                    >
                      {#if mediaUrl}
                        {#if message.media?.type === "image"}
                          {@const imagePath = message.media.path}
                          <button
                            type="button"
                            class="mb-2 block max-w-full cursor-zoom-in rounded-lg focus-visible:outline-2"
                            aria-label="Enlarge shared image"
                            onclick={() => openSharedImage(mediaUrl, imagePath)}
                          >
                            <img
                              src={mediaUrl}
                              width={message.media.width}
                              height={message.media.height}
                              alt="Chat attachment"
                              class="max-h-[22rem] max-w-full rounded-lg object-contain"
                              loading="lazy"
                            />
                          </button>
                        {:else}
                          <video
                            src={mediaUrl}
                            controls
                            class="mb-2 max-h-[22rem] max-w-full rounded-lg"
                          >
                            <track kind="captions" />
                          </video>
                        {/if}
                      {/if}
                      {#if message.content}
                        <p class="whitespace-pre-wrap break-words">
                          {message.content}
                        </p>
                      {/if}
                      <p
                        class="mt-1 text-xs opacity-70"
                        class:text-right={isMe}
                        class:text-left={!isMe}
                        title={messageTime(message.creationDate)}
                      >
                        {relativeMessageDate(message.creationDate)}
                      </p>
                    </div>
                  </div>
                </div>
              {/if}
            {/each}
          </div>
        </div>
      {:else}
        <div class="flex flex-1 items-center justify-center p-4">
          <EmptyState
            icon={MessageCircle}
            title="Select a conversation"
            description="Choose a chat from the list to view its messages."
          />
        </div>
      {/if}
    </section>
  </div>

  <dialog
    bind:this={imageDialog}
    class="modal"
    aria-labelledby="shared-image-title"
    onclose={() => (sharedImage = undefined)}
  >
    <div class="modal-box">
      <h2 id="shared-image-title" class="mb-3 text-lg font-semibold">
        Shared image
      </h2>
      {#if sharedImage}
        <img
          src={sharedImage.url}
          alt="Enlarged chat attachment"
          class="max-h-[65dvh] w-full rounded-lg object-contain"
        />
      {/if}
      <div class="modal-action">
        {#if sharedImage}
          <a
            class="btn btn-outline"
            href={sharedImage.url}
            download={sharedImage.filename}
          >
            <Download class="size-4" />
            Download image
          </a>
        {/if}
        <form method="dialog"><button class="btn">Close</button></form>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop">
      <button aria-label="Close shared image">Close</button>
    </form>
  </dialog>
{/if}
