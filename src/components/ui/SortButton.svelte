<script lang="ts">
  import type { SortDirection } from "@/lib/sortable.svelte.ts";
  import { ArrowDown, ArrowUp, ArrowUpDown } from "@lucide/svelte";

  let {
    class: className,
    label,
    direction,
    onSort,
    announceDirection = false,
  }: {
    class: string;
    label: string;
    direction?: SortDirection;
    onSort: () => void;
    announceDirection?: boolean;
  } = $props();
</script>

<button type="button" class="btn gap-1 {className}" onclick={onSort}>
  {label}
  {#if direction === "ascending"}
    <ArrowUp class="size-4" aria-hidden="true" />
  {:else if direction === "descending"}
    <ArrowDown class="size-4" aria-hidden="true" />
  {:else}
    <ArrowUpDown class="size-4 opacity-60" aria-hidden="true" />
  {/if}
  {#if announceDirection && direction}
    <span class="sr-only">({direction})</span>
  {/if}
</button>
