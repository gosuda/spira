type SlotIndex = Map<string, HTMLElement>;

function indexSlots(into: SlotIndex, scope: ParentNode): void {
	if (scope instanceof HTMLElement && scope.tagName === "SPIRA-SLOT") {
		const id = scope.getAttribute("id");
		if (id !== null && !into.has(id)) {
			into.set(id, scope);
		}
	}
	for (const candidate of Array.from(
		scope.querySelectorAll<HTMLElement>("spira-slot"),
	)) {
		const id = candidate.getAttribute("id");
		if (id !== null && !into.has(id)) {
			into.set(id, candidate);
		}
	}
}

export function installSlotMover(root: ParentNode = document): void {
	const pass = (): boolean => {
		let installed = false;
		const slots: SlotIndex = new Map();
		indexSlots(slots, root);
		for (const template of Array.from(
			root.querySelectorAll<HTMLTemplateElement>("template[data-spira-slot]"),
		)) {
			const id = template.dataset.spiraSlot;
			if (id === undefined) {
				continue;
			}
			const slot = slots.get(id);
			if (slot === undefined || !root.contains(slot)) {
				continue;
			}
			for (const child of Array.from(slot.childNodes)) {
				child.remove();
			}
			const inserted = Array.from(template.content.childNodes);
			slot.append(...inserted);
			for (const node of inserted) {
				if (node instanceof Element) {
					indexSlots(slots, node);
				}
			}
			installed = true;
			template.remove();
		}
		return installed;
	};

	const maxInstallPassesPerDrain = 1024;

	const move = (): void => {
		for (let iteration = 0; iteration < maxInstallPassesPerDrain; iteration++) {
			if (!pass()) {
				break;
			}
		}
	};

	const observer = new MutationObserver(() => {
		move();
	});
	observer.observe(root, { childList: true, subtree: true });
	move();
}
