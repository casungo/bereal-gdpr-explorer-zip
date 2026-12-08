<script lang="ts">
  import MediaTimelineView from "@/components/ui/MediaTimelineView.svelte";
  import type { MediaMap, Memory } from "@/lib/types";

  let {
    memories = [],
    media,
  }: {
    memories?: Memory[];
    media: MediaMap;
  } = $props();
</script>

<MediaTimelineView items={memories} itemName="memory" {media} />
