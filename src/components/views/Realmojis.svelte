<script lang="ts">
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import { exportToCsv } from "@/lib/export";
  import type { MediaMap, Realmoji } from "@/lib/types";
  import { Download, ImageOff, Smile } from "@lucide/svelte";
  import { format, isValid } from "date-fns";

  interface Props {
    realmojis?: Realmoji[];
    media?: MediaMap;
  }

  let { realmojis = [], media = {} }: Props = $props();

  let selectedEmoji = $state<string | null>(null);
  let sortOrder = $state<"newest" | "oldest">("newest");
  let dialog = $state<HTMLDialogElement>();
  let selfie = $state<{ url: string; filename: string }>();

  const emojiCounts = $derived.by(() => {
    const counts = new Map<string, number>();
    for (const { emoji } of realmojis) {
      counts.set(emoji, (counts.get(emoji) ?? 0) + 1);
    }
    return counts;
  });

  const visibleRealmojis = $derived.by(() => {
    const filtered = realmojis.filter(
      ({ emoji }) => selectedEmoji === null || emoji === selectedEmoji,
    );
    return filtered.sort((a, b) => {
      const first = Date.parse(a.creationDate || a.createdAt);
      const second = Date.parse(b.creationDate || b.createdAt);
      if (Number.isNaN(first)) return Number.isNaN(second) ? 0 : 1;
      if (Number.isNaN(second)) return -1;
      return sortOrder === "newest" ? second - first : first - second;
    });
  });

  function displayDate(realmoji: Realmoji) {
    const date = new Date(realmoji.creationDate || realmoji.createdAt);
    return isValid(date) ? format(date, "PP") : "Unknown date";
  }

  function openSelfie(url: string, path: string) {
    selfie = { url, filename: path.split("/").pop() || "realmoji" };
    dialog?.showModal();
  }

  function exportRealmojis() {
    exportToCsv(
      visibleRealmojis.map((realmoji) => ({
        id: realmoji.id,
        emoji: realmoji.emoji,
        creationDate: realmoji.creationDate || realmoji.createdAt,
        username: realmoji.username,
        mediaPath: realmoji.media?.path,
      })),
      "realmojis.csv",
    );
  }
</script>

{#if realmojis.length === 0}
  <EmptyState icon={Smile} title="No Realmojis found" />
{:else}
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div
        class="flex flex-wrap gap-2"
        role="group"
        aria-label="Filter by emoji"
      >
        <button
          class="btn btn-sm {selectedEmoji === null
            ? 'btn-primary'
            : 'btn-outline'}"
          aria-pressed={selectedEmoji === null}
          onclick={() => (selectedEmoji = null)}
        >
          All ({realmojis.length})
        </button>
        {#each emojiCounts as [emoji, count] (emoji)}
          <button
            class="btn btn-sm {selectedEmoji === emoji
              ? 'btn-primary'
              : 'btn-outline'}"
            aria-pressed={selectedEmoji === emoji}
            onclick={() => (selectedEmoji = emoji)}
          >
            {emoji || "No emoji"} ({count})
          </button>
        {/each}
      </div>

      <div class="flex flex-wrap gap-2">
        <select
          class="select select-sm w-auto"
          aria-label="Sort Realmojis by date"
          bind:value={sortOrder}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <button
          class="btn btn-outline btn-sm"
          onclick={exportRealmojis}
          disabled={visibleRealmojis.length === 0}
        >
          <Download class="size-4" />
          Export CSV
        </button>
      </div>
    </div>

    {#if visibleRealmojis.length === 0}
      <EmptyState
        icon={Smile}
        title="No Realmojis match this filter"
        actionLabel="Show all"
        onAction={() => (selectedEmoji = null)}
      />
    {:else}
      <div class="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        {#each visibleRealmojis as realmoji}
          {@const path = realmoji.media?.path}
          {@const url = path ? media[path] : undefined}
          <article
            class="card overflow-hidden border border-base-300 bg-base-100"
          >
            {#if path && url}
              <button
                type="button"
                class="block cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2"
                aria-label={`Enlarge ${realmoji.emoji} Realmoji from ${displayDate(realmoji)}`}
                onclick={() => openSelfie(url, path)}
              >
                <img
                  src={url}
                  alt="Realmoji selfie"
                  class="aspect-square w-full object-cover"
                  loading="lazy"
                />
              </button>
            {:else}
              <div
                class="flex aspect-square flex-col items-center justify-center gap-1 bg-base-200 p-2 text-center text-xs text-base-content/70"
              >
                <ImageOff class="size-6" />
                Selfie unavailable
              </div>
            {/if}
            <div class="flex flex-wrap items-center gap-x-2 px-3 py-2">
              <span class="text-xl">{realmoji.emoji}</span>
              <span class="text-sm text-base-content/70"
                >{displayDate(realmoji)}</span
              >
            </div>
          </article>
        {/each}
      </div>
    {/if}
  </div>

  <dialog
    bind:this={dialog}
    class="modal"
    aria-labelledby="realmoji-selfie-title"
    onclose={() => (selfie = undefined)}
  >
    <div class="modal-box">
      <h2 id="realmoji-selfie-title" class="mb-3 text-lg font-semibold">
        Realmoji selfie
      </h2>
      {#if selfie}
        <img
          src={selfie.url}
          alt="Enlarged Realmoji selfie"
          class="max-h-[65dvh] w-full rounded-lg object-contain"
        />
      {/if}
      <div class="modal-action">
        {#if selfie}
          <a
            class="btn btn-outline"
            href={selfie.url}
            download={selfie.filename}
          >
            <Download class="size-4" />
            Download selfie
          </a>
        {/if}
        <form method="dialog"><button class="btn">Close</button></form>
      </div>
    </div>
    <form method="dialog" class="modal-backdrop">
      <button aria-label="Close selfie preview">Close</button>
    </form>
  </dialog>
{/if}
