<script lang="ts">
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import { exportToCsv } from "@/lib/export";
  import type { Comment, MediaMap, Post, User } from "@/lib/types";
  import { Download, ImageOff, MessageCircle, Search } from "@lucide/svelte";
  import { format, isValid } from "date-fns";

  interface Props {
    comments?: Comment[];
    user?: User;
    media?: MediaMap;
    posts?: Post[];
  }

  let { comments = [], user, media = {}, posts = [] }: Props = $props();

  let search = $state("");
  const query = $derived(search.trim().toLowerCase());
  const postsById = $derived(new Map(posts.map((post) => [post.id, post])));
  const visibleComments = $derived(
    query
      ? comments.filter((comment) =>
          [
            comment.text,
            comment.postId,
            comment.author?.username ?? user?.username,
          ].some((value) => value?.toLowerCase().includes(query)),
        )
      : comments,
  );

  function displayDate(value?: string) {
    if (!value) return "";
    const date = new Date(value);
    return isValid(date) ? format(date, "PPp") : "Unknown date";
  }

  function exportComments() {
    exportToCsv(
      visibleComments.map((comment) => ({
        id: comment.id,
        text: comment.text,
        author: comment.author?.username ?? user?.username,
        postId: comment.postId,
        creationDate: comment.creationDate,
      })),
      "comments.csv",
    );
  }
</script>

{#if comments.length === 0}
  <EmptyState icon={MessageCircle} title="No comments found" />
{:else}
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <label class="input w-full sm:max-w-sm">
        <Search class="size-4 opacity-60" />
        <input
          type="search"
          bind:value={search}
          aria-label="Search comments"
          placeholder="Search comments"
        />
      </label>
      <button
        class="btn btn-outline btn-sm"
        onclick={exportComments}
        disabled={visibleComments.length === 0}
      >
        <Download class="size-4" />
        Export CSV
      </button>
    </div>

    {#if visibleComments.length === 0}
      <EmptyState
        icon={Search}
        title="No comments match this search"
        actionLabel="Clear search"
        onAction={() => (search = "")}
      />
    {:else}
      <div class="grid gap-3">
        {#each visibleComments as comment}
          {@const post = postsById.get(comment.postId)}
          {@const postImage =
            post &&
            [post.primary, post.secondary].find(
              (image) => image?.mediaType === "image" && media[image.path],
            )}
          <article
            class="card flex-row flex-wrap items-start gap-4 border border-base-300 bg-base-100 p-4"
          >
            <div class="min-w-0 flex-1 space-y-2">
              <p class="whitespace-pre-wrap wrap-anywhere">{comment.text}</p>
              <p class="text-sm text-base-content/70">
                {comment.author?.username ?? user?.username ?? "Unknown author"}
                {#if comment.creationDate}
                  <span class="ml-2">{displayDate(comment.creationDate)}</span>
                {/if}
              </p>
              <p class="text-xs wrap-anywhere text-base-content/70">
                Post {comment.postId}
              </p>
            </div>
            {#if post}
              <div
                class="flex max-w-full items-center gap-2 rounded-lg bg-base-200 p-2 text-sm"
              >
                {#if postImage}
                  <img
                    class="size-12 shrink-0 rounded object-cover"
                    src={media[postImage.path]}
                    alt="Post preview"
                    loading="lazy"
                  />
                {:else}
                  <div
                    class="flex size-12 shrink-0 items-center justify-center rounded bg-base-300"
                    aria-label="Post image unavailable"
                    role="img"
                  >
                    <ImageOff class="size-5" />
                  </div>
                {/if}
                <p>
                  {displayDate(post.takenAt || post.creationDate) ||
                    "Unknown date"}
                </p>
              </div>
            {/if}
          </article>
        {/each}
      </div>
    {/if}
  </div>
{/if}
