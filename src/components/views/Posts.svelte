<script lang="ts">
  import MediaTimelineView from "@/components/ui/MediaTimelineView.svelte";
  import type { Comment, MediaMap, Post } from "@/lib/types";

  let {
    posts = [],
    media,
    comments,
  }: {
    posts?: Post[];
    media: MediaMap;
    comments?: Comment[];
  } = $props();
</script>

<MediaTimelineView items={posts} itemName="post" {media} {comments} />
