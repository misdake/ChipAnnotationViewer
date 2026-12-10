export function computeChipReorderTargetIndex(
    nodeCount: number,
    fromDisplayIndex: number,
    overDisplayIndex: number,
    placeAfter: boolean,
): number | null {
    if (nodeCount <= 1) return null;
    if (fromDisplayIndex < 0 || fromDisplayIndex >= nodeCount) return null;
    if (overDisplayIndex < 0 || overDisplayIndex >= nodeCount) return null;

    const rawInsertDisplay = placeAfter ? overDisplayIndex + 1 : overDisplayIndex;
    const finalDisplayIndex = rawInsertDisplay > fromDisplayIndex ? rawInsertDisplay - 1 : rawInsertDisplay;
    if (finalDisplayIndex < 0 || finalDisplayIndex >= nodeCount || finalDisplayIndex === fromDisplayIndex) {
        return null;
    }
    return (nodeCount - 1) - finalDisplayIndex;
}

export function reorderByIds<T extends { readonly id: string }>(
    items: readonly T[],
    orderedIds: readonly string[],
): T[] {
    const byId = new Map<string, T>();
    for (const item of items) {
        byId.set(item.id, item);
    }
    const result: T[] = [];
    const seen = new Set<string>();
    for (const id of orderedIds) {
        const match = byId.get(id);
        if (match && !seen.has(id)) {
            seen.add(id);
            result.push(match);
        }
    }
    for (const item of items) {
        if (!seen.has(item.id)) {
            result.push(item);
        }
    }
    return result;
}
