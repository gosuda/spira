<script lang="ts">
	import { Deferred, InfiniteScroll, Link } from "@inertiajs/svelte";

	type Order = {
		id: string;
		placed: string;
		status: "open" | "cancelled";
		total: string;
	};

	let { orders, filters, totals, user, cartCount }: {
		orders: { data: readonly Order[] };
		filters: { status: Order["status"] | "" };
		totals?: { count: number; amount: string };
		user: { id: string };
		cartCount: number;
	} = $props();
</script>

<svelte:head><title>Order history | spira shop</title></svelte:head>

<h1>Order history</h1>
<p>Account #{user.id} · <a href="/cart">Cart ({cartCount})</a></p>
<nav aria-label="Filter orders">
	<Link href="/history" aria-current={!filters.status ? "page" : undefined}>All orders</Link>
	<Link href="/history?status=open" aria-current={filters.status === "open" ? "page" : undefined}>Open</Link>
	<Link href="/history?status=cancelled" aria-current={filters.status === "cancelled" ? "page" : undefined}>Cancelled</Link>
</nav>
<Deferred data="totals">
	{#snippet fallback()}
		<p aria-busy="true">Calculating totals…</p>
	{/snippet}
	{#if totals}
		<p id="totals" role="status">{totals.count} {totals.count === 1 ? "order" : "orders"} · {totals.amount}</p>
	{/if}
</Deferred>
{#if orders.data.length}
	<InfiniteScroll data="orders" as="ul" id="orders" onlyNext preserveUrl>
		{#each orders.data as order (order.id)}
			<li>
				<h2><Link href={`/history/${order.id}`}>Order #{order.id}</Link></h2>
				<p><time datetime={order.placed}>{order.placed}</time> · {order.status} · {order.total}</p>
			</li>
		{/each}
		{#snippet loading()}
			<p role="status">Loading more orders…</p>
		{/snippet}
	</InfiniteScroll>
{:else}
	<p>{filters.status ? `No ${filters.status} orders.` : "You have no orders yet."}</p>
{/if}
<Link href="/history/catalog">Browse catalog</Link>
