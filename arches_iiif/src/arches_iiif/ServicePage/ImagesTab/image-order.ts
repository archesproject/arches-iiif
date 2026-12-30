// New orders of a service's images, as lists of image ids.

// The dragged image takes the target's place; the images between them
// shift one place towards where it came from.
export function dropOnto(
    orderedIds: string[],
    draggedId: string,
    targetId: string,
): string[] {
    const from = orderedIds.indexOf(draggedId);
    const to = orderedIds.indexOf(targetId);
    if (from === -1 || to === -1 || from === to) {
        return orderedIds;
    }
    const order = [...orderedIds];
    order.splice(from, 1);
    order.splice(to, 0, draggedId);
    return order;
}

// Moves the chosen images, keeping their order, so the first of them ends
// up at `position` (1-based) in the new order.
export function moveToPosition(
    orderedIds: string[],
    movingIds: Set<string>,
    position: number,
): string[] {
    const moving = orderedIds.filter((id) => movingIds.has(id));
    const rest = orderedIds.filter((id) => !movingIds.has(id));
    const index = Math.min(Math.max(position - 1, 0), rest.length);
    return [...rest.slice(0, index), ...moving, ...rest.slice(index)];
}

// The highest position the chosen images can be moved to.
export function lastMovePosition(total: number, movingCount: number): number {
    return total - movingCount + 1;
}
