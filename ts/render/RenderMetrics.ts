export function deviceScale(): number {
    return Math.max(1, window.devicePixelRatio || 1);
}

export function splitTextLines(text: string): string[] {
    return text.split(/\^\^|\r?\n/);
}

export function quarterTurnToRadians(rotation: number): number {
    const normalized = ((Math.round(rotation) % 4) + 4) % 4;
    switch (normalized) {
        case 1:
            return Math.PI / 2;
        case 2:
            return Math.PI;
        case 3:
            return -Math.PI / 2;
        default:
            return 0;
    }
}

export function quantizeFontSize(fontSize: number): number {
    if (!Number.isFinite(fontSize) || fontSize < 3) return 3;
    return Math.max(16, Math.pow(2, Math.ceil(Math.log2(fontSize))));
}

export function selectTextFontBucket(fontSize: number, currentBucket: number): number {
    if (
        currentBucket >= 16
        && fontSize >= currentBucket * 0.42
        && fontSize <= currentBucket * 1.15
    ) {
        return currentBucket;
    }
    return quantizeFontSize(fontSize);
}

export function quantizeStrokeAlpha(alpha: number): number {
    if (!Number.isFinite(alpha)) return 0;
    const clamped = Math.max(0, Math.min(1, alpha));
    return Math.round(clamped * 255) / 255;
}

export function needsStrokeRebuild(
    builtWidth: number,
    nextWidth: number,
    tolerance: number = 0.03,
): boolean {
    if (builtWidth <= 0 && nextWidth <= 0) return false;
    if (builtWidth <= 0 || nextWidth <= 0) return true;
    return Math.abs(nextWidth - builtWidth) / Math.max(1e-6, builtWidth) > tolerance;
}

export function computeTextStrokeWidth(fontSizePx: number, dpr: number = 1): number {
    if (!Number.isFinite(fontSizePx) || fontSizePx <= 0) return 0;
    const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
    return Math.min(2.2 * safeDpr, fontSizePx * 0.10);
}
