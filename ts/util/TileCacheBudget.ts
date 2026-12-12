export interface TileCacheBudgetInput {
    screenWidth: number;
    screenHeight: number;
    devicePixelRatio: number;
    deviceMemoryGb?: number;
    isMobile: boolean;
}

export interface TileCacheBudget {
    maxBytes: number;
    maxEntries: number;
    ramCapBytes: number;
    desiredBytes: number;
}

const MB = 1024 * 1024;
const MIN_DESKTOP_BYTES = 64 * MB;
const MIN_MOBILE_BYTES = 48 * MB;
const MAX_DESKTOP_BYTES = 256 * MB;
const MAX_MOBILE_BYTES = 96 * MB;
const DEFAULT_DESKTOP_RAM_CAP = 192 * MB;
const DEFAULT_MOBILE_RAM_CAP = 64 * MB;
const MAX_ENTRIES = 1024;

export function computeTileCacheBudget(input: TileCacheBudgetInput): TileCacheBudget {
    const isMobile = !!input.isMobile;
    const minBytes = isMobile ? MIN_MOBILE_BYTES : MIN_DESKTOP_BYTES;
    const maxCapBytes = isMobile ? MAX_MOBILE_BYTES : MAX_DESKTOP_BYTES;

    let ramCapBytes: number;
    if (typeof input.deviceMemoryGb === 'number' && Number.isFinite(input.deviceMemoryGb) && input.deviceMemoryGb > 0) {
        const rawCap = input.deviceMemoryGb * 32 * MB;
        ramCapBytes = Math.min(maxCapBytes, Math.max(minBytes, rawCap));
    } else {
        ramCapBytes = isMobile ? DEFAULT_MOBILE_RAM_CAP : DEFAULT_DESKTOP_RAM_CAP;
    }

    const dpr = Math.max(1, Number.isFinite(input.devicePixelRatio) ? input.devicePixelRatio : 1);
    const wPx = Math.max(320, Number.isFinite(input.screenWidth) ? input.screenWidth : 1280) * dpr;
    const hPx = Math.max(320, Number.isFinite(input.screenHeight) ? input.screenHeight : 720) * dpr;
    const screenRgbaBytes = wPx * hPx * 4;
    const desiredBytes = Math.round(screenRgbaBytes * 16);

    const maxBytes = Math.max(minBytes, Math.min(desiredBytes, ramCapBytes));

    return {
        maxBytes,
        maxEntries: MAX_ENTRIES,
        ramCapBytes,
        desiredBytes,
    };
}

export function detectTileCacheBudget(): TileCacheBudget {
    const hasWindow = typeof window !== 'undefined';
    const hasNavigator = typeof navigator !== 'undefined';

    const screenWidth = hasWindow
        ? Math.max(window.screen ? window.screen.width : 0, window.innerWidth || 0, 320)
        : 1920;
    const screenHeight = hasWindow
        ? Math.max(window.screen ? window.screen.height : 0, window.innerHeight || 0, 320)
        : 1080;
    const devicePixelRatio = hasWindow ? Math.max(1, window.devicePixelRatio || 1) : 1;
    const isMobile = hasNavigator ? /Mobi|Android/i.test(navigator.userAgent || '') : false;
    const rawMem = hasNavigator ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined;
    const deviceMemoryGb = typeof rawMem === 'number' && Number.isFinite(rawMem) && rawMem > 0 ? rawMem : undefined;

    return computeTileCacheBudget({
        screenWidth,
        screenHeight,
        devicePixelRatio,
        deviceMemoryGb,
        isMobile,
    });
}
