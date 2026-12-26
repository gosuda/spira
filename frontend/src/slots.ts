function indexSlots(root: ParentNode): Map<string, HTMLElement> {
	const index = new Map<string, HTMLElement>();
	for (const slot of root.querySelectorAll<HTMLElement>("spira-slot")) {
		const id = slot.getAttribute("id");
		if (id !== null && !index.has(id)) {
			index.set(id, slot);
		}
	}
	return index;
}

function addNewSlots(
	nodes: readonly Node[],
	index: Map<string, HTMLElement>,
): void {
	for (const node of nodes) {
		if (!(node instanceof Element)) {
			continue;
		}
		if (node.tagName.toLowerCase() === "spira-slot") {
			const id = node.getAttribute("id");
			if (id !== null && !index.has(id)) {
				index.set(id, node as HTMLElement);
			}
		}
		for (const slot of node.querySelectorAll<HTMLElement>("spira-slot")) {
			const id = slot.getAttribute("id");
			if (id !== null && !index.has(id)) {
				index.set(id, slot);
			}
		}
	}
}

export function installSlotMover(root: ParentNode = document): void {
	const move = (): void => {
		const slots = indexSlots(root);
		let pending = Array.from(
			root.querySelectorAll<HTMLTemplateElement>("template[data-spira-slot]"),
		);
		let progressed = true;
		while (progressed && pending.length > 0) {
			progressed = false;
			const nextPending: HTMLTemplateElement[] = [];
			for (const template of pending) {
				const id = template.dataset.spiraSlot;
				if (id === undefined) {
					continue;
				}
				const slot = slots.get(id);
				if (slot === undefined || !root.contains(slot)) {
					if (slot !== undefined) {
						slots.delete(id);
					}
					nextPending.push(template);
					continue;
				}
				for (const child of Array.from(slot.childNodes)) {
					child.remove();
				}
				const moved = Array.from(template.content.childNodes);
				slot.append(...moved);
				template.remove();
				addNewSlots(moved, slots);
				progressed = true;
			}
			pending = nextPending;
		}
	};

	const observer = new MutationObserver(() => {
		move();
	});
	observer.observe(root, { childList: true, subtree: true });
	move();
}
