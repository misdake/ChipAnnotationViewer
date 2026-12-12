/** The chip is a browsing context. Only aid identifies the document. */
export function listedContext(chips: readonly string[], preferred: string, available: (name: string) => boolean): string {
    if (!Array.isArray(chips)) return '';
    if (preferred && chips.includes(preferred) && available(preferred)) return preferred;
    return chips.find(name => !!name && available(name)) || '';
}

export function documentSnapshot(title: string, data: unknown): string {
    return JSON.stringify({ title: title.trim(), data });
}

/** Resolve each resource once, preserving the original instance array in the document. */
export async function resolveResources<T>(names: readonly string[], fetchResource: (name: string) => Promise<T>) {
    const resources = new Map<string, T>();
    const missing: string[] = [];
    await Promise.all(Array.from(new Set(names), async name => {
        const value = await fetchResource(name).catch((): T | null => null);
        if (value) resources.set(name, value);
        else missing.push(name);
    }));
    return { resources, missing };
}
