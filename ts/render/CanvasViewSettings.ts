export type GridLayer = 'background' | 'foreground';
export type GridSpacingMode = 'auto' | 'fixed';
export type GridStyle = 'solid' | 'dashed' | 'dots';

export interface GridSettings {
    readonly enabled: boolean;
    readonly layer: GridLayer;
    readonly spacingMode: GridSpacingMode;
    readonly fixedSpacingMm: number;
    readonly style: GridStyle;
    readonly color: string;
    readonly opacity: number;
    readonly showSubgrid: boolean;
}

export interface ScaleBarSettings {
    readonly enabled: boolean;
}

export interface CanvasViewSettings {
    readonly backgroundColor: string;
    readonly grid: GridSettings;
    readonly scaleBar: ScaleBarSettings;
}

export interface GridSpec {
    readonly majorStepMm: number;
    readonly majorStepDevPx: number;
    readonly majorAlphaFactor: number;
    readonly subdivisions: number;
    readonly minorStepMm: number | null;
    readonly minorStepDevPx: number | null;
    readonly minorAlphaFactor: number;
}

export interface ScaleBarMetrics {
    readonly lengthMm: number;
    readonly widthCssPx: number;
    readonly label: string;
}

export const CANVAS_VIEW_SETTINGS_STORAGE_KEY = 'chipannotation-canvas-view-settings-v1';

export const BACKGROUND_COLOR_PRESETS: readonly string[] = [
    '#000000',
    '#0d1117',
    '#0f172a',
    '#1f2937',
    '#334155',
    '#64748b',
    '#94a3b8',
    '#cbd5e1',
    '#f1f5f9',
    '#ffffff',
];

export const GRID_COLOR_PRESETS: readonly string[] = [
    '#ffffff',
    '#cbd5e1',
    '#94a3b8',
    '#475569',
    '#000000',
    '#38bdf8',
    '#34d399',
    '#fbbf24',
    '#f87171',
    '#a78bfa',
];

export const FIXED_GRID_SPACING_PRESETS_MM: readonly number[] = [
    10, 5, 2, 1, 0.5, 0.2, 0.1,
];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/;
const NICE_FACTORS = [1, 2, 5];

export function createDefaultCanvasViewSettings(): CanvasViewSettings {
    return {
        backgroundColor: '#000000',
        grid: {
            enabled: false,
            layer: 'background',
            spacingMode: 'auto',
            fixedSpacingMm: 1,
            style: 'solid',
            color: '#94a3b8',
            opacity: 0.3,
            showSubgrid: true,
        },
        scaleBar: {
            enabled: true,
        },
    };
}

function normalizeHexColor(value: unknown, fallback: string): string {
    if (typeof value !== 'string') return fallback;
    const trimmed = value.trim().toLowerCase();
    return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, value));
}

export function normalizeCanvasViewSettings(raw: unknown): CanvasViewSettings {
    const defaults = createDefaultCanvasViewSettings();
    if (!raw || typeof raw !== 'object') return defaults;
    const obj = raw as Record<string, unknown>;
    const rawGrid = (obj.grid && typeof obj.grid === 'object' ? obj.grid : {}) as Record<string, unknown>;
    const rawScaleBar = (obj.scaleBar && typeof obj.scaleBar === 'object' ? obj.scaleBar : {}) as Record<string, unknown>;

    const layer: GridLayer = rawGrid.layer === 'foreground' ? 'foreground' : 'background';
    const spacingMode: GridSpacingMode = rawGrid.spacingMode === 'fixed' ? 'fixed' : 'auto';
    const style: GridStyle =
        rawGrid.style === 'dashed' || rawGrid.style === 'dots' ? rawGrid.style : 'solid';

    return {
        backgroundColor: normalizeHexColor(obj.backgroundColor, defaults.backgroundColor),
        grid: {
            enabled: typeof rawGrid.enabled === 'boolean' ? rawGrid.enabled : defaults.grid.enabled,
            layer,
            spacingMode,
            fixedSpacingMm: clampNumber(rawGrid.fixedSpacingMm, 0.001, 10000, defaults.grid.fixedSpacingMm),
            style,
            color: normalizeHexColor(rawGrid.color, defaults.grid.color),
            opacity: clampNumber(rawGrid.opacity, 0.05, 1, defaults.grid.opacity),
            showSubgrid: typeof rawGrid.showSubgrid === 'boolean' ? rawGrid.showSubgrid : defaults.grid.showSubgrid,
        },
        scaleBar: {
            enabled: typeof rawScaleBar.enabled === 'boolean' ? rawScaleBar.enabled : defaults.scaleBar.enabled,
        },
    };
}

export function parseHexColorNumber(hex: string, fallback: number = 0x000000): number {
    if (typeof hex !== 'string') return fallback;
    const normalized = hex.trim().toLowerCase();
    if (!HEX_COLOR_RE.test(normalized)) return fallback;
    return parseInt(normalized.slice(1), 16);
}

export function areCanvasViewSettingsEqual(a: CanvasViewSettings, b: CanvasViewSettings): boolean {
    const na = normalizeCanvasViewSettings(a);
    const nb = normalizeCanvasViewSettings(b);
    return na.backgroundColor === nb.backgroundColor
        && na.scaleBar.enabled === nb.scaleBar.enabled
        && na.grid.enabled === nb.grid.enabled
        && na.grid.layer === nb.grid.layer
        && na.grid.spacingMode === nb.grid.spacingMode
        && Math.abs(na.grid.fixedSpacingMm - nb.grid.fixedSpacingMm) < 1e-9
        && na.grid.style === nb.grid.style
        && na.grid.color === nb.grid.color
        && Math.abs(na.grid.opacity - nb.grid.opacity) < 1e-9
        && na.grid.showSubgrid === nb.grid.showSubgrid;
}

function getDefaultStorage(): Storage | undefined {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            return window.localStorage;
        }
    } catch {
        // Storage may be unavailable under privacy restrictions.
    }
    return undefined;
}

export function loadCanvasViewSettings(storage: Pick<Storage, 'getItem'> | undefined = getDefaultStorage()): CanvasViewSettings {
    if (!storage) return createDefaultCanvasViewSettings();
    try {
        const raw = storage.getItem(CANVAS_VIEW_SETTINGS_STORAGE_KEY);
        if (!raw) return createDefaultCanvasViewSettings();
        return normalizeCanvasViewSettings(JSON.parse(raw));
    } catch {
        return createDefaultCanvasViewSettings();
    }
}

export function saveCanvasViewSettings(
    settings: CanvasViewSettings,
    storage: Pick<Storage, 'setItem'> | undefined = getDefaultStorage(),
): void {
    if (!storage) return;
    try {
        storage.setItem(CANVAS_VIEW_SETTINGS_STORAGE_KEY, JSON.stringify(normalizeCanvasViewSettings(settings)));
    } catch {
        // Ignore quota or privacy mode storage errors.
    }
}

function snapFloatingDecimal(value: number): number {
    return Number(value.toPrecision(12));
}

function pickAutoStepMm(cssPxPerMm: number, targetMinCssPx: number): { stepMm: number; mantissa: number } {
    const rawMinMm = targetMinCssPx / cssPxPerMm;
    const minExp = Math.floor(Math.log10(rawMinMm)) - 1;
    for (let exp = minExp; exp <= minExp + 4; exp++) {
        const power = Math.pow(10, exp);
        for (const mantissa of NICE_FACTORS) {
            const candidate = snapFloatingDecimal(mantissa * power);
            if (candidate * cssPxPerMm >= targetMinCssPx - 1e-9) {
                return { stepMm: candidate, mantissa };
            }
        }
    }
    return { stepMm: snapFloatingDecimal(rawMinMm), mantissa: 1 };
}

function leadingMantissaDigit(value: number): number {
    if (!(value > 0) || !Number.isFinite(value)) return 1;
    const exp = Math.floor(Math.log10(value));
    const norm = value / Math.pow(10, exp);
    return Math.round(norm * 1000) / 1000;
}

export function computeGridSpec(pxPerMm: number, dpr: number, grid: GridSettings): GridSpec | null {
    if (!grid || !grid.enabled || !(pxPerMm > 0) || !Number.isFinite(pxPerMm)) {
        return null;
    }

    const safeDpr = Math.max(1, Number.isFinite(dpr) && dpr > 0 ? dpr : 1);
    const cssPxPerMm = pxPerMm / safeDpr;

    let majorStepMm: number;
    let mantissa: number;

    if (grid.spacingMode === 'fixed') {
        majorStepMm = clampNumber(grid.fixedSpacingMm, 0.001, 10000, 1);
        const multipliers = [2, 2.5, 2]; // 1 -> 2 -> 5 -> 10 cycle
        let stepIdx = 0;
        let guard = 0;
        while (majorStepMm * cssPxPerMm < 10 && guard < 36) {
            majorStepMm = snapFloatingDecimal(majorStepMm * multipliers[stepIdx % multipliers.length]);
            stepIdx++;
            guard++;
        }
        mantissa = leadingMantissaDigit(majorStepMm);
    } else {
        const picked = pickAutoStepMm(cssPxPerMm, 72);
        majorStepMm = picked.stepMm;
        mantissa = picked.mantissa;
    }

    const subdivisions = Math.abs(mantissa - 2) < 0.05 ? 4 : 5;
    const majorStepCssPx = majorStepMm * cssPxPerMm;
    const majorStepDevPx = majorStepMm * pxPerMm;
    const majorAlphaFactor = majorStepCssPx >= 12
        ? 1
        : clampNumber((majorStepCssPx - 4) / 8, 0.25, 1, 1);

    let minorStepMm: number | null = null;
    let minorStepDevPx: number | null = null;
    let minorAlphaFactor = 0;

    if (grid.showSubgrid && subdivisions > 1) {
        const candidateMinorMm = snapFloatingDecimal(majorStepMm / subdivisions);
        const candidateMinorCssPx = candidateMinorMm * cssPxPerMm;
        if (candidateMinorCssPx >= 10) {
            minorStepMm = candidateMinorMm;
            minorStepDevPx = candidateMinorMm * pxPerMm;
            minorAlphaFactor = Math.min(1, (candidateMinorCssPx - 10) / 14) * 0.42;
        }
    }

    return {
        majorStepMm,
        majorStepDevPx,
        majorAlphaFactor,
        subdivisions,
        minorStepMm,
        minorStepDevPx,
        minorAlphaFactor,
    };
}

export function formatPhysicalLength(lengthMm: number): string {
    if (!(lengthMm > 0) || !Number.isFinite(lengthMm)) return '0 mm';
    if (lengthMm >= 1 - 1e-12) {
        return `${Number(lengthMm.toPrecision(6))} mm`;
    }
    const um = lengthMm * 1000;
    if (um >= 1 - 1e-12) {
        return `${Number(um.toPrecision(6))} μm`;
    }
    const nm = lengthMm * 1e6;
    return `${Number(nm.toPrecision(6))} nm`;
}

export function computeScaleBar(
    pxPerMm: number,
    dpr: number,
    maxCssWidth: number = 128,
): ScaleBarMetrics | null {
    if (!(pxPerMm > 0) || !Number.isFinite(pxPerMm) || !(maxCssWidth > 0) || !Number.isFinite(maxCssWidth)) {
        return null;
    }
    const safeDpr = Math.max(1, Number.isFinite(dpr) && dpr > 0 ? dpr : 1);
    const cssPxPerMm = pxPerMm / safeDpr;
    const maxMm = maxCssWidth / cssPxPerMm;
    const maxExp = Math.floor(Math.log10(maxMm)) + 1;

    let bestLengthMm = 0;
    for (let exp = maxExp; exp >= maxExp - 4; exp--) {
        const power = Math.pow(10, exp);
        for (let i = NICE_FACTORS.length - 1; i >= 0; i--) {
            const candidate = snapFloatingDecimal(NICE_FACTORS[i] * power);
            if (candidate <= maxMm * (1 + 1e-9)) {
                bestLengthMm = candidate;
                break;
            }
        }
        if (bestLengthMm > 0) break;
    }

    if (!(bestLengthMm > 0)) {
        bestLengthMm = snapFloatingDecimal(maxMm);
    }

    return {
        lengthMm: bestLengthMm,
        widthCssPx: bestLengthMm * cssPxPerMm,
        label: formatPhysicalLength(bestLengthMm),
    };
}
