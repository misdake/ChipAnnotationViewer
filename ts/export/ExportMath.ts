import { AnnotationCameraRect } from '../data/Annotation';
import { computeTextStrokeWidth } from '../render/RenderMetrics';
import { ChipNode } from '../scene/ChipNode';

export const MM_PER_INCH = 25.4;
export const MAX_EXPORT_DIMENSION = 65535;
export const EXPORT_HIGH_MP_WARNING = 200;
export const EXPORT_VIEW_FIT_PADDING_MM = 0.5;

export function padWorldRect(
    rect: AnnotationCameraRect,
    paddingMm: number = EXPORT_VIEW_FIT_PADDING_MM,
): AnnotationCameraRect {
    const pad = Math.max(0, Number.isFinite(paddingMm) ? paddingMm : 0);
    return {
        x1: Math.min(rect.x1, rect.x2) - pad,
        y1: Math.min(rect.y1, rect.y2) - pad,
        x2: Math.max(rect.x1, rect.x2) + pad,
        y2: Math.max(rect.y1, rect.y2) + pad,
    };
}

export type ExportDensityUnit = 'mm' | 'in' | 'ratio';
export type PhysicalDensityUnit = 'mm' | 'in';
export type ExportImageFormat = 'jpeg' | 'png';

export const SINGLE_CHIP_RATIO_PRESETS = [1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1] as const;

export interface ExportDimensions {
    readonly widthMm: number;
    readonly heightMm: number;
    readonly width: number;
    readonly height: number;
    readonly megapixels: number;
}

export interface ExportTileSlice {
    readonly x: number;
    readonly width: number;
}

export interface ExportStripPlan {
    readonly index: number;
    readonly y: number;
    readonly height: number;
    readonly tiles: readonly ExportTileSlice[];
}

export interface ExportRectLike {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
}

export interface ExportChipScaleLike {
    readonly chipScale: {
        readonly isPhysical: boolean;
        readonly mmPerPixel: number;
    };
    readonly transform: {
        readonly scale: number;
    };
    getEffectiveWorldAABB?: () => ExportRectLike | null;
}

export interface ExportDensityPreset {
    readonly value: number;
    readonly pxPerMm: number;
    readonly isNativeMax: boolean;
}

export function dpiToPxPerMm(dpi: number): number {
    if (!Number.isFinite(dpi) || dpi <= 0) return 0;
    return dpi / MM_PER_INCH;
}

export function pxPerMmToDpi(pxPerMm: number): number {
    if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) return 0;
    return pxPerMm * MM_PER_INCH;
}

export function formatDensityInputValue(
    pxPerMm: number,
    unit: ExportDensityUnit,
    mmPerPixel?: number,
): string {
    if (unit === 'ratio') {
        if (!mmPerPixel || !Number.isFinite(mmPerPixel) || mmPerPixel <= 0) return '';
        const ratio = computeSingleChipEffectiveRatio(mmPerPixel, pxPerMm);
        if (!Number.isFinite(ratio) || ratio <= 0) return '';
        return String(Math.round(ratio * 100000) / 100000);
    }
    const raw = unit === 'in' ? pxPerMmToDpi(pxPerMm) : pxPerMm;
    if (!Number.isFinite(raw) || raw <= 0) return '';
    return String(Math.round(raw * 100) / 100);
}

export function computeExportDimensions(
    rect: AnnotationCameraRect | null,
    pxPerMm: number,
): ExportDimensions {
    if (!rect || !Number.isFinite(pxPerMm) || pxPerMm <= 0) {
        return { widthMm: 0, heightMm: 0, width: 0, height: 0, megapixels: 0 };
    }
    const widthMm = Math.abs(rect.x2 - rect.x1);
    const heightMm = Math.abs(rect.y2 - rect.y1);
    if (!(widthMm > 0) || !(heightMm > 0)) {
        return { widthMm: 0, heightMm: 0, width: 0, height: 0, megapixels: 0 };
    }
    const width = Math.max(1, Math.round(widthMm * pxPerMm));
    const height = Math.max(1, Math.round(heightMm * pxPerMm));
    return {
        widthMm,
        heightMm,
        width,
        height,
        megapixels: (width * height) / 1_000_000,
    };
}

export function computeSingleChipRatioPxPerMm(mmPerPixel: number, ratio: number): number {
    if (!Number.isFinite(mmPerPixel) || mmPerPixel <= 0 || !Number.isFinite(ratio) || ratio <= 0) {
        return 0;
    }
    return ratio / mmPerPixel;
}

export function computeSingleChipEffectiveRatio(mmPerPixel: number, pxPerMm: number): number {
    if (!Number.isFinite(mmPerPixel) || mmPerPixel <= 0 || !Number.isFinite(pxPerMm) || pxPerMm <= 0) {
        return 0;
    }
    return pxPerMm * mmPerPixel;
}

export function formatExportRatioLabel(ratio: number): string {
    if (!Number.isFinite(ratio) || ratio <= 0) return '-';
    if (ratio >= 0.99) {
        const rounded = Math.round(ratio);
        if (Math.abs(ratio - rounded) <= 0.015 * rounded) {
            return `${rounded}:1`;
        }
        return `${Math.round(ratio * 100) / 100}:1`;
    }
    const inv = 1 / ratio;
    const roundedInv = Math.round(inv);
    if (Math.abs(inv - roundedInv) <= 0.015 * roundedInv) {
        return `1:${roundedInv}`;
    }
    return `1:${Math.round(inv * 100) / 100}`;
}

function rectsIntersect(a: ExportRectLike, b: ExportRectLike): boolean {
    const ax1 = Math.min(a.x1, a.x2);
    const ay1 = Math.min(a.y1, a.y2);
    const ax2 = Math.max(a.x1, a.x2);
    const ay2 = Math.max(a.y1, a.y2);
    const bx1 = Math.min(b.x1, b.x2);
    const by1 = Math.min(b.y1, b.y2);
    const bx2 = Math.max(b.x1, b.x2);
    const by2 = Math.max(b.y1, b.y2);
    return ax1 < bx2 && ax2 > bx1 && ay1 < by2 && ay2 > by1;
}

export function computeMaxNativePxPerMm(
    nodes: readonly ExportChipScaleLike[],
    rect: AnnotationCameraRect | null,
): number {
    let intersectedMax = 0;
    let allMax = 0;
    for (const node of nodes) {
        const mmPerPixel = node?.chipScale?.mmPerPixel;
        const scale = node?.transform?.scale || 1;
        if (!Number.isFinite(mmPerPixel) || mmPerPixel <= 0 || !Number.isFinite(scale) || scale <= 0) {
            continue;
        }
        const density = 1 / (mmPerPixel * scale);
        if (density > allMax) {
            allMax = density;
        }
        if (rect && typeof node.getEffectiveWorldAABB === 'function') {
            const box = node.getEffectiveWorldAABB();
            if (box && rectsIntersect(rect, box) && density > intersectedMax) {
                intersectedMax = density;
            }
        }
    }
    if (intersectedMax > 0) return intersectedMax;
    if (allMax > 0) return allMax;
    return 100;
}

export function computeDensityPresets(
    maxNativePxPerMm: number,
    unit: PhysicalDensityUnit,
): ExportDensityPreset[] {
    const safeMaxPxPerMm = Number.isFinite(maxNativePxPerMm) && maxNativePxPerMm > 0 ? maxNativePxPerMm : 100;
    const maxVal = unit === 'in' ? pxPerMmToDpi(safeMaxPxPerMm) : safeMaxPxPerMm;
    const minVal = maxVal / 14;
    const upperCutoff = maxVal * 0.85;
    const baseExp = Math.floor(Math.log10(Math.max(1e-6, maxVal)));
    const niceSteps: number[] = [];

    for (let exp = baseExp - 2; exp <= baseExp + 1; exp++) {
        const pow = Math.pow(10, exp);
        for (const factor of [1, 2, 5]) {
            const candidate = Number((factor * pow).toPrecision(12));
            if (candidate >= minVal && candidate < upperCutoff) {
                niceSteps.push(candidate);
            }
        }
    }

    const picked = niceSteps.slice(-4);
    const presets: ExportDensityPreset[] = picked.map(val => ({
        value: Math.round(val * 100) / 100,
        pxPerMm: unit === 'in' ? dpiToPxPerMm(val) : val,
        isNativeMax: false,
    }));

    presets.push({
        value: Math.round(maxVal * 100) / 100,
        pxPerMm: safeMaxPxPerMm,
        isNativeMax: true,
    });
    return presets;
}

export function computeDefaultExportPxPerMm(
    nodes: readonly ExportChipScaleLike[],
    rect: AnnotationCameraRect | null,
): number {
    let chosen = computeMaxNativePxPerMm(nodes, rect);
    if (rect) {
        const longSideMm = Math.max(Math.abs(rect.x2 - rect.x1), Math.abs(rect.y2 - rect.y1));
        if (longSideMm > 0) {
            const maxDefaultLongSidePx = nodes.length === 1 ? 16384 : 12000;
            if (longSideMm * chosen > maxDefaultLongSidePx) {
                let snapped = 0;
                if (nodes.length === 1) {
                    for (let i = SINGLE_CHIP_RATIO_PRESETS.length - 1; i >= 0; i--) {
                        const candidate = chosen * SINGLE_CHIP_RATIO_PRESETS[i];
                        if (longSideMm * candidate <= maxDefaultLongSidePx) {
                            snapped = candidate;
                            break;
                        }
                    }
                }
                chosen = snapped > 0 ? snapped : Math.max(1, maxDefaultLongSidePx / longSideMm);
            }
        }
    }
    return Math.round(chosen * 1000) / 1000;
}

export function computeExportUiScale(width: number, height: number): number {
    const minSide = Math.min(width, height);
    if (!Number.isFinite(minSide) || minSide <= 0) return 1;
    return Math.max(1, minSide / 1080);
}

export function computeExportTextStrokeWidth(fontSizePx: number): number {
    return computeTextStrokeWidth(fontSizePx, 1);
}

export const MAX_EXPORT_TILE_WIDTH = 8192;
export const MAX_EXPORT_STRIP_HEIGHT = 2048;
export const MIN_EXPORT_STRIP_HEIGHT = 256;
export const TARGET_EXPORT_STRIP_PIXELS = 16 * 1024 * 1024; // 16M px = 64 MiB RGBA

export interface ExportStripGeometry {
    readonly maxTileWidth: number;
    readonly stripHeight: number;
}

export function chooseExportStripGeometry(width: number, height: number): ExportStripGeometry {
    const safeW = Math.max(1, Math.floor(width));
    const safeH = Math.max(1, Math.floor(height));
    const rawStripH = Math.floor(TARGET_EXPORT_STRIP_PIXELS / safeW);
    const alignedStripH = Math.floor(rawStripH / 16) * 16;
    const stripHeight = Math.max(
        MIN_EXPORT_STRIP_HEIGHT,
        Math.min(MAX_EXPORT_STRIP_HEIGHT, alignedStripH),
    );
    const rawTileW = Math.floor(TARGET_EXPORT_STRIP_PIXELS / Math.max(1, Math.min(safeH, stripHeight)) / 16) * 16;
    const maxTileWidth = Math.min(MAX_EXPORT_TILE_WIDTH, Math.max(1024, rawTileW));
    return { maxTileWidth, stripHeight };
}

export function planExportStrips(
    width: number,
    height: number,
    maxTileWidth: number = 2048,
    stripHeight: number = 256,
): ExportStripPlan[] {
    const safeW = Math.max(0, Math.floor(width));
    const safeH = Math.max(0, Math.floor(height));
    const safeTileW = Math.max(16, Math.floor(maxTileWidth));
    const safeStripH = Math.max(16, Math.floor(stripHeight));
    if (safeW === 0 || safeH === 0) return [];

    const strips: ExportStripPlan[] = [];
    let index = 0;
    for (let y = 0; y < safeH; y += safeStripH) {
        const rows = Math.min(safeStripH, safeH - y);
        const tiles: ExportTileSlice[] = [];
        for (let x = 0; x < safeW; x += safeTileW) {
            tiles.push({
                x,
                width: Math.min(safeTileW, safeW - x),
            });
        }
        strips.push({ index, y, height: rows, tiles });
        index++;
    }
    return strips;
}

export function isSingleChipNodes(nodes: readonly ChipNode[]): boolean {
    return nodes.length === 1;
}
