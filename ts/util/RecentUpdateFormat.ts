export type RecentUpdateKind = 'chip' | 'annotation-create' | 'annotation-update' | 'comment';

export interface RecentUpdateLike {
    kind: RecentUpdateKind;
    chip?: string;
    chips?: string[];
    chipDisplay?: string;
    aid?: number;
    title?: string;
    userName?: string;
}

export interface RecentUpdateChipSummary {
    chips: string[];
    label: string;
    fullList: string;
    isMultiChip: boolean;
}

export interface RecentUpdateRowDisplay {
    badge: string;
    badgeClass: string;
    text: string;
    title: string;
    href: string;
    primaryChip: string;
    aid: number;
    isMultiChip: boolean;
}

/**
 * Resolves deduplicated, non-empty chip identifiers from a recent update event.
 */
export function resolveRecentUpdateChips(event: RecentUpdateLike): string[] {
    const rawList = Array.isArray(event.chips) && event.chips.length > 0
        ? event.chips
        : (event.chip ? [event.chip] : []);
    const result: string[] = [];
    for (let i = 0; i < rawList.length; i++) {
        const raw = rawList[i];
        const trimmed = typeof raw === 'string' ? raw.trim() : '';
        if (!trimmed || result.indexOf(trimmed) >= 0) continue;
        result.push(trimmed);
    }
    return result;
}

function resolveDisplayNames(
    chips: string[],
    resolveDisplayName?: (chipName: string) => string | undefined,
): string[] {
    const names: string[] = [];
    for (let i = 0; i < chips.length; i++) {
        const chip = chips[i];
        const resolved = resolveDisplayName ? resolveDisplayName(chip) : undefined;
        const trimmed = typeof resolved === 'string' ? resolved.trim() : '';
        names.push(trimmed || chip);
    }
    return names;
}

/**
 * Formats chip names for compact row display and full tooltip listing.
 */
export function formatRecentUpdateChipSummary(
    event: RecentUpdateLike,
    resolveDisplayName?: (chipName: string) => string | undefined,
): RecentUpdateChipSummary {
    const chips = resolveRecentUpdateChips(event);
    if (chips.length === 0) {
        const fallback = (event.chipDisplay || '').trim();
        return {
            chips,
            label: fallback,
            fullList: fallback,
            isMultiChip: false,
        };
    }
    if (chips.length === 1) {
        const displayOverride = (event.chipDisplay || '').trim();
        const resolved = resolveDisplayName ? resolveDisplayName(chips[0]) : undefined;
        const trimmedResolved = typeof resolved === 'string' ? resolved.trim() : '';
        const single = displayOverride || trimmedResolved || chips[0];
        return {
            chips,
            label: single,
            fullList: single,
            isMultiChip: false,
        };
    }

    const names = resolveDisplayNames(chips, resolveDisplayName);
    if (names.length === 2) {
        return {
            chips,
            label: `${names[0]} + ${names[1]}`,
            fullList: `${names[0]}, ${names[1]}`,
            isMultiChip: true,
        };
    }

    return {
        chips,
        label: `${names[0]}, ${names[1]} +${names.length - 2}`,
        fullList: names.join(', '),
        isMultiChip: true,
    };
}

/**
 * Builds a shareable URL query string for a recent update entry.
 */
export function buildRecentUpdateHref(event: RecentUpdateLike): string {
    const isChip = event.kind === 'chip';
    const aid = !isChip && event.aid && event.aid > 0 ? event.aid : 0;
    const chips = resolveRecentUpdateChips(event);
    const primaryChip = chips[0] || '';
    if (!isChip && aid > 0 && (chips.length > 1 || !primaryChip)) {
        return `?annotation=${aid}`;
    }
    if (!isChip && aid > 0) {
        return `?chip=${encodeURIComponent(primaryChip)}&annotation=${aid}`;
    }
    if (primaryChip) {
        return `?chip=${encodeURIComponent(primaryChip)}`;
    }
    return '?';
}

/**
 * Formats badge, row text, full tooltip text, and link href for a recent update event.
 */
export function formatRecentUpdateRow(
    event: RecentUpdateLike,
    resolveDisplayName?: (chipName: string) => string | undefined,
): RecentUpdateRowDisplay {
    const isChip = event.kind === 'chip';
    const isComment = event.kind === 'comment';
    const badge = isChip ? 'Chip' : isComment ? 'Comment' : event.kind === 'annotation-create' ? 'Annotation' : 'Updated';
    const badgeClass = isChip ? 'chip' : isComment ? 'comment' : event.kind === 'annotation-create' ? 'create' : 'update';
    const summary = formatRecentUpdateChipSummary(event, resolveDisplayName);
    const byUser = event.userName ? ` by ${event.userName}` : '';

    const buildText = (chipText: string): string => {
        if (isChip) return chipText;
        if (isComment) {
            if (event.title) {
                return `Comment on ${event.title}${chipText ? ` (${chipText})` : ''}${byUser}`;
            }
            return `Comment on ${chipText || 'Unknown'}${byUser}`;
        }
        return `${event.title || 'Untitled'}${chipText ? ` (${chipText})` : ''}${byUser}`;
    };

    const aid = !isChip && event.aid && event.aid > 0 ? event.aid : 0;
    return {
        badge,
        badgeClass,
        text: buildText(summary.label),
        title: buildText(summary.fullList),
        href: buildRecentUpdateHref(event),
        primaryChip: summary.chips[0] || '',
        aid,
        isMultiChip: summary.isMultiChip,
    };
}
