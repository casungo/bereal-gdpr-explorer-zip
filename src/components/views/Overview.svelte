<script lang="ts">
  import {
    Archive,
    ArrowRight,
    Users,
    GalleryHorizontal,
    SmilePlus,
    RefreshCcw,
    CheckCircle,
    Lock,
  } from "@lucide/svelte";
  import EmptyState from "@/components/ui/EmptyState.svelte";
  import DownloadDialog from "@/components/ui/DownloadDialog.svelte";
  import { format } from "date-fns";
  import type {
    BeRealData,
    MediaMap,
    Post,
    Memory,
    Realmoji,
  } from "@/lib/types";

  let {
    data,
    media,
    onBrowseMemories,
  }: {
    data: BeRealData;
    media: MediaMap;
    onBrowseMemories: () => void;
  } = $props();

  const posts = $derived(data.posts ?? []);
  const memories = $derived(data.memories ?? []);
  const friends = $derived(data.friends ?? []);
  const realmojis = $derived(data.realmojis ?? []);
  function captureDate(post: Post | Memory): Date {
    return new Date(
      post.takenAt ?? ("takenTime" in post ? post.takenTime : ""),
    );
  }

  function mergeMoment(
    first: Post | Memory,
    second: Post | Memory,
  ): Post | Memory {
    const [preferred, other] =
      "takenTime" in second ? [second, first] : [first, second];
    return {
      ...other,
      ...preferred,
      id: preferred.id || other.id,
      takenAt:
        "takenTime" in preferred
          ? (preferred.takenAt ?? preferred.takenTime)
          : preferred.takenAt,
      primary: preferred.primary?.path ? preferred.primary : other.primary,
      secondary: preferred.secondary?.path
        ? preferred.secondary
        : other.secondary,
      btsMedia: preferred.btsMedia?.path ? preferred.btsMedia : other.btsMedia,
      caption: preferred.caption ?? other.caption,
      location: preferred.location ?? other.location,
      lateInSeconds: preferred.lateInSeconds ?? other.lateInSeconds,
    };
  }

  const allPosts = $derived.by(() => {
    type Moment = { post: Post | Memory; keys: Set<string> };
    const moments = new Set<Moment>();
    const byKey = new Map<string, Moment>();

    for (const post of [...posts, ...memories]) {
      const keys = [];
      if (post.id) keys.push(`id:${post.id}`);
      const timestamp = captureDate(post).getTime();
      const path =
        post.primary?.path ||
        ("frontImage" in post ? post.frontImage.path : "");
      if (Number.isFinite(timestamp) && path) {
        keys.push(`capture:${timestamp}:${path}`);
      }

      const matches = new Set<Moment>();
      for (const key of keys) {
        const match = byKey.get(key);
        if (match) matches.add(match);
      }
      const moment: Moment = { post, keys: new Set(keys) };
      for (const match of matches) {
        moment.post = mergeMoment(match.post, moment.post);
        for (const key of match.keys) moment.keys.add(key);
        moments.delete(match);
      }
      for (const key of moment.keys) byKey.set(key, moment);
      moments.add(moment);
    }
    return [...moments].map((moment) => moment.post);
  });
  let downloadDialogOpen = $state(false);

  const archiveDates = $derived(
    allPosts
      .map(captureDate)
      .filter((date) => !Number.isNaN(date.getTime()))
      .sort((a, b) => a.getTime() - b.getTime()),
  );
  const archivePeriod = $derived(
    archiveDates.length === 0
      ? ""
      : archiveDates.length === 1
        ? format(archiveDates[0], "MMMM yyyy")
        : `${format(archiveDates[0], "MMM yyyy")}–${format(
            archiveDates[archiveDates.length - 1],
            "MMM yyyy",
          )}`,
  );

  const postsByMonth = $derived.by(() => {
    const counts: Record<string, number> = {};
    for (const date of archiveDates) {
      const month = format(date, "yyyy-MM");
      counts[month] = (counts[month] ?? 0) + 1;
    }
    return counts;
  });

  const frequencyChartData = $derived(
    Object.entries(postsByMonth)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, count]) => {
        const [year, monthNumber] = month.split("-").map(Number);
        return {
          name: format(new Date(year, monthNumber - 1, 1), "MMM yy"),
          posts: count,
        };
      }),
  );

  const LATE_THRESHOLD_SECONDS = 5 * 60;
  const timedPosts = $derived(
    allPosts.filter(
      (post) => "isLate" in post || typeof post.lateInSeconds === "number",
    ),
  );
  const latePosts = $derived(
    timedPosts.filter((post) =>
      "isLate" in post
        ? post.isLate
        : (post.lateInSeconds ?? 0) > LATE_THRESHOLD_SECONDS,
    ).length,
  );
  const onTimePosts = $derived(timedPosts.length - latePosts);
  const onTimePercentage = $derived(
    timedPosts.length ? Math.round((onTimePosts / timedPosts.length) * 100) : 0,
  );

  const postsWithRetakes = $derived(
    posts.filter((post) => typeof post.retakeCounter === "number"),
  );
  const totalRetakes = $derived(
    postsWithRetakes.reduce((sum, post) => sum + (post.retakeCounter ?? 0), 0),
  );
  const avgRetakes = $derived(
    postsWithRetakes.length > 0
      ? (totalRetakes / postsWithRetakes.length).toFixed(1)
      : "Not provided",
  );

  const realmojiCounts = $derived.by(() =>
    realmojis.reduce(
      (acc: Record<string, number>, realmoji: Realmoji) => {
        acc[realmoji.emoji] = (acc[realmoji.emoji] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    ),
  );

  interface TopRealmoji {
    name: string;
    value: number;
  }

  const topRealmojis: TopRealmoji[] = $derived(
    Object.entries(realmojiCounts)
      .map(([name, value]) => ({
        name,
        value: value as number,
      }))
      .sort((a, b) => b.value - a.value),
  );

  const topRealmojiWithImages = $derived.by(() =>
    realmojis
      .filter(
        (r: Realmoji) =>
          topRealmojis.slice(0, 5).some((tr) => tr.name === r.emoji) &&
          r.media?.path,
      )
      .reduce(
        (acc: Record<string, Realmoji>, r: Realmoji) => {
          if (!acc[r.emoji]) {
            acc[r.emoji] = r;
          }
          return acc;
        },
        {} as Record<string, (typeof realmojis)[0]>,
      ),
  );

  const visibilityCounts = $derived.by(() =>
    posts.reduce(
      (acc: Record<string, number>, post: Post) => {
        const key = !post.visibility?.length
          ? "Not provided"
          : post.visibility.includes("friends-of-friends")
            ? "Friends of Friends"
            : "Friends";
        acc[key] = (acc[key] || 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    ),
  );

  const maxFrequencyValue = $derived(
    Math.max(1, ...frequencyChartData.map((d) => d.posts)),
  );
</script>

<div class="space-y-6">
  <section
    class="overflow-hidden rounded-2xl bg-primary text-primary-content shadow-sm"
    aria-labelledby="archive-ready-title"
  >
    <div
      class="flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between md:p-8"
    >
      <div class="max-w-2xl">
        <div class="mb-3 flex items-center gap-2 text-sm font-semibold">
          <CheckCircle class="size-5" />
          Import complete
        </div>
        <h2
          id="archive-ready-title"
          class="text-2xl font-bold tracking-tight text-balance md:text-3xl"
        >
          Your archive is ready to keep.
        </h2>
        <p class="mt-3 max-w-prose leading-relaxed text-primary-content/80">
          We found {allPosts.length}
          {allPosts.length === 1 ? " memory" : " memories"}{archivePeriod
            ? ` from ${archivePeriod}`
            : ""}. Save a complete, date-organized copy with both cameras,
          merged photos, metadata, and available videos.
        </p>
        <p class="mt-4 flex items-center gap-2 text-sm text-primary-content/75">
          <Lock class="size-4 shrink-0" />
          Prepared entirely in this browser. Nothing is uploaded.
        </p>
      </div>

      <div class="flex shrink-0 flex-col gap-3 sm:flex-row md:flex-col">
        <button
          class="btn border-0 bg-primary-content text-primary hover:bg-primary-content/90"
          disabled={allPosts.length === 0}
          onclick={() => (downloadDialogOpen = true)}
        >
          <Archive class="size-5" />
          Download complete archive
        </button>
        <button
          class="btn btn-ghost text-primary-content hover:bg-primary-content/10"
          onclick={onBrowseMemories}
        >
          Browse memories
          <ArrowRight class="size-4" />
        </button>
      </div>
    </div>
  </section>

  <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
    <div class="stats bg-base-100 shadow">
      <div class="stat">
        <div class="stat-figure text-secondary">
          <GalleryHorizontal class="w-8 h-8" />
        </div>
        <div class="stat-title">Total Posts</div>
        <div class="stat-value">
          {allPosts.length}
        </div>
        <div class="stat-desc">Includes posts and memories</div>
      </div>
    </div>

    <div class="stats bg-base-100 shadow">
      <div class="stat">
        <div class="stat-figure text-success">
          <CheckCircle class="w-8 h-8" />
        </div>
        <div class="stat-title">On-Time Posts</div>
        <div class="stat-value text-success">
          {timedPosts.length ? `${onTimePercentage}%` : "N/A"}
        </div>
        <div class="stat-desc">
          Posted within
          {LATE_THRESHOLD_SECONDS / 60}
          mins
        </div>
      </div>
    </div>

    <div class="stats bg-base-100 shadow">
      <div class="stat">
        <div class="stat-figure text-warning">
          <RefreshCcw class="w-8 h-8" />
        </div>
        <div class="stat-title">Avg. Retakes</div>
        <div class="stat-value">
          {avgRetakes}
        </div>
        <div class="stat-desc">For regular posts</div>
      </div>
    </div>

    <div class="stats bg-base-100 shadow">
      <div class="stat">
        <div class="stat-figure text-info">
          <Users class="w-8 h-8" />
        </div>
        <div class="stat-title">Total Friends</div>
        <div class="stat-value">
          {friends.length}
        </div>
      </div>
    </div>

    <div class="stats bg-base-100 shadow">
      <div class="stat">
        <div class="stat-figure text-accent">
          <SmilePlus class="w-8 h-8" />
        </div>
        <div class="stat-title">Top Realmoji</div>
        <div class="stat-value text-2xl">
          {topRealmojis[0]?.name || "N/A"}
        </div>
        <div class="stat-desc">
          {topRealmojis[0]?.value || 0}
          times
        </div>
      </div>
    </div>
  </div>

  <div class="grid gap-6 md:grid-cols-1 lg:grid-cols-2">
    <div class="card min-w-0 bg-base-100 shadow-xl lg:col-span-2">
      <div class="card-body">
        <h2 class="card-title">Posting Frequency</h2>
        <p class="text-base-content/70">
          Your total number of posts and memories per month
        </p>

        {#if frequencyChartData.length > 0}
          <div class="w-full overflow-x-auto pb-6">
            <div
              class="flex min-w-max items-end justify-start gap-3 px-2 pt-4 sm:justify-center"
            >
              {#each frequencyChartData as item}
                <div class="flex w-12 flex-col items-center gap-2">
                  <div
                    class="w-8 rounded-t bg-primary transition-all duration-300 hover:bg-primary/80"
                    style="height: {Math.max(
                      12,
                      (item.posts / maxFrequencyValue) * 200,
                    )}px"
                    title="{item.name}: {item.posts} {item.posts === 1
                      ? 'post'
                      : 'posts'}"
                  ></div>
                  <div
                    class="origin-top text-center text-xs text-base-content/70"
                  >
                    {item.name}
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {:else}
          <EmptyState
            icon={GalleryHorizontal}
            title="No posting activity yet"
            description="Posts and memories will appear here when they are present in the export."
          />
        {/if}
      </div>
    </div>

    <div class="card bg-base-100 shadow-xl">
      <div class="card-body">
        <h2 class="card-title">On-Time vs. Late Posts</h2>
        <p class="text-base-content/70">
          Posts made within vs after the notification timeframe
        </p>

        {#if timedPosts.length > 0}
          <div class="flex items-center justify-center">
            <div class="relative h-48 w-48">
              <div
                class="absolute inset-0 rounded-full"
                style="background: conic-gradient(
								var(--color-success) 0deg {onTimePercentage * 3.6}deg,
								var(--color-error) {onTimePercentage * 3.6}deg 360deg
							)"
              ></div>
              <div
                class="absolute inset-4 bg-base-100 rounded-full flex items-center justify-center"
              >
                <div class="text-center">
                  <div class="text-2xl font-bold">
                    {onTimePercentage}%
                  </div>
                  <div class="text-sm">On Time</div>
                </div>
              </div>
            </div>
          </div>

          <div class="mt-4 flex flex-wrap justify-center gap-4">
            <div class="flex items-center space-x-2">
              <div class="w-4 h-4 bg-success rounded"></div>
              <span class="text-sm">On Time ({onTimePosts})</span>
            </div>
            <div class="flex items-center space-x-2">
              <div class="w-4 h-4 bg-error rounded"></div>
              <span class="text-sm">Late ({latePosts})</span>
            </div>
          </div>
        {:else}
          <EmptyState
            icon={CheckCircle}
            title="No timing data"
            description="Timing insights appear when the export includes posting delays or late flags."
          />
        {/if}
      </div>
    </div>

    <div class="card bg-base-100 shadow-xl">
      <div class="card-body">
        <h2 class="card-title">Post Visibility</h2>
        <p class="text-base-content/70">
          The audience you typically share your posts with
        </p>

        {#if posts.length > 0 && Object.entries(visibilityCounts).length > 0}
          <div class="space-y-4">
            {#each Object.entries(visibilityCounts) as [visibility, count]}
              {@const percentage = Math.round(
                ((count as number) / posts.length) * 100,
              )}
              <div>
                <div class="flex justify-between mb-1">
                  <span class="text-sm font-medium">{visibility}</span>
                  <span class="text-sm"
                    >{count as number}
                    ({percentage}%)</span
                  >
                </div>
                <div class="w-full bg-base-300 rounded-full h-2">
                  <div
                    class="bg-primary h-2 rounded-full transition-all duration-300"
                    style="width: {percentage}%"
                  ></div>
                </div>
              </div>
            {/each}
          </div>
        {:else}
          <EmptyState
            icon={Users}
            title="No visibility data"
            description="Audience insights need regular post records in the export."
          />
        {/if}
      </div>
    </div>

    <div class="card min-w-0 bg-base-100 shadow-xl lg:col-span-2">
      <div class="card-body">
        <h2 class="card-title">Top 5 Realmojis</h2>
        <p class="text-base-content/70">Your most frequently used reactions</p>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          {#if topRealmojis.length > 0}
            <div class="space-y-3">
              {#each topRealmojis.slice(0, 5) as realmoji, index}
                {@const percentage = topRealmojis[0]
                  ? Math.round((realmoji.value / topRealmojis[0].value) * 100)
                  : 0}
                <div class="flex items-center space-x-3">
                  <span class="text-2xl w-8">{realmoji.name}</span>
                  <div class="flex-1">
                    <div class="flex justify-between mb-1">
                      <span class="text-sm font-medium"
                        >{realmoji.value}
                        uses</span
                      >
                      <span class="text-sm">{percentage}%</span>
                    </div>
                    <div class="w-full bg-base-300 rounded-full h-2">
                      <div
                        class="h-2 rounded-full transition-all duration-300"
                        class:bg-primary={index === 0}
                        class:bg-secondary={index === 1}
                        class:bg-accent={index === 2}
                        class:bg-info={index === 3}
                        class:bg-warning={index >= 4}
                        style="width: {percentage}%"
                      ></div>
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {:else}
            <EmptyState
              icon={SmilePlus}
              title="No realmojis found"
              description="Reaction insights will appear when realmoji data is present."
            />
          {/if}

          {#if topRealmojis.length > 0 && Object.keys(topRealmojiWithImages).length > 0}
            <div class="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2">
              {#each Object.values(topRealmojiWithImages) as realmoji}
                {@const r = realmoji as Realmoji}
                {#if r.media && r.media.path && media[r.media.path]}
                  <div
                    class="relative aspect-square rounded-lg overflow-hidden border border-base-300"
                  >
                    <img
                      src={media[r.media.path]}
                      alt={r.emoji}
                      class="w-full h-full object-cover"
                    />
                    <div
                      class="absolute top-1 right-1 text-2xl"
                      style="text-shadow: 0 0 5px black"
                    >
                      {r.emoji}
                    </div>
                  </div>
                {/if}
              {/each}
            </div>
          {:else if topRealmojis.length > 0}
            <div
              class="flex items-center justify-center h-32 text-base-content/50"
            >
              <div class="text-center">
                <SmilePlus class="w-12 h-12 mx-auto mb-2 opacity-50" />
                <p>No realmoji images available</p>
              </div>
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>
</div>

<DownloadDialog
  isOpen={downloadDialogOpen}
  onOpenChange={(open) => (downloadDialogOpen = open)}
  posts={allPosts}
  mediaMap={media}
  defaultZipName="bereal-complete-archive"
  itemName="memory"
/>
