<script lang="ts">
  import type { SortDirection } from "@/lib/sortable.svelte.ts";
  import SortButton from "./SortButton.svelte";

  let {
    label,
    direction,
    onSort,
  }: {
    label: string;
    direction?: SortDirection;
    onSort: () => void;
  } = $props();
</script>

<th scope="col" aria-sort={direction}>
  <SortButton
    class="btn-ghost btn-sm p-0 font-bold"
    {label}
    {direction}
    {onSort}
  />
</th>
