<script lang="ts">
	import { Link } from "@inertiajs/svelte";

	let { error }: { error: { status: number; message: string } } = $props();
</script>

<svelte:head><title>{error.status} | spira shop</title></svelte:head>

<h1>Order history ({error.status})</h1>
<p role="alert">{error.message}</p>
<Link href="/history">All orders</Link>
