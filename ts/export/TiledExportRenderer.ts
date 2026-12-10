import { AnnotationCameraRect } from '../data/Annotation';
import { DrawablePolyline } from '../editable/DrawablePolyline';
import { DrawableText } from '../editable/DrawableText';
import { CanvasViewSettings, computeGridSpec, computeScaleBar, GridLayer, GridSettings, GridSpec } from '../render/CanvasViewSettings';
import { quarterTurnToRadians, splitTextLines } from '../render/RenderMetrics';
import { ChipNode } from '../scene/ChipNode';
import { QuarterTurn } from '../scene/ChipTransform';
import { computeEffectiveMaskBounds, prepareMaskPolygons, rectIntersectsAnyPolygon } from '../scene/MaskGeometry';
import { AffineProjection2D, computeTileLevel, Projection2D, snapNearPowerOfTwo } from '../scene/Projection2D';
import { createScaleHelper } from '../scene/ScaleHelper';
import { computeChipScreenRect, computeTileScreenRect, computeTileVertices } from '../tile/TileGeometry';
import { getDefaultTileCache } from '../tile/TileCache';
import { AABB } from '../util/AABB';
import { alphaOf } from '../util/Color';
import { detectTileCacheBudget } from '../util/TileCacheBudget';
import { ExportTilePool, ExportTileResource, ExportTileSchedule } from './ExportTileCache';
import {
    chooseExportStripGeometry,
    computeExportDimensions,
    computeExportTextStrokeWidth,
    computeExportUiScale,
    ExportImageFormat,
    planExportStrips,
} from './ExportMath';

export interface TiledExportProgress {
    readonly phase: 'picking' | 'downloading' | 'rendering' | 'encoding' | 'saving';
    readonly downloadedTiles: number;
    readonly totalTiles: number;
    readonly completedStrips: number;
    readonly totalStrips: number;
    readonly message: string;
}

export interface TiledExportOptions {
    readonly rect: AnnotationCameraRect;
    readonly pxPerMm: number;
    readonly format: ExportImageFormat;
    readonly quality: number; // 1..100 for JPEG
    readonly transparent: boolean; // PNG only
    readonly includeAnnotations: boolean;
    readonly includeGrid: boolean;
    readonly includeScaleBar: boolean;
    readonly fileName: string;
    readonly nodes: readonly ChipNode[];
    readonly polylines: readonly DrawablePolyline[];
    readonly texts: readonly DrawableText[];
    readonly viewSettings: CanvasViewSettings;
    readonly signal?: AbortSignal;
    readonly onProgress?: (progress: TiledExportProgress) => void;
}

export interface TiledExportResult {
    readonly cancelled: boolean;
    readonly width: number;
    readonly height: number;
    readonly bytesWritten: number;
    readonly usedFileStream: boolean;
}

interface FileSystemWritableLike {
    write(data: Uint8Array): Promise<void>;
    close(): Promise<void>;
    abort?(reason?: unknown): Promise<void>;
}

interface SaveFilePickerWindow extends Window {
    showSaveFilePicker?: (options?: {
        suggestedName?: string;
        types?: { description: string; accept: Record<string, string[]> }[];
    }) => Promise<{
        createWritable(): Promise<FileSystemWritableLike>;
    }>;
}

interface ExportCanvasTile extends ExportTileResource {
    readonly image: CanvasImageSource;
}

interface LoadedTileResult {
    readonly tile: ExportCanvasTile;
    readonly cropX?: number;
    readonly cropY?: number;
    readonly cropW?: number;
    readonly cropH?: number;
}

function loadHtmlImageFallback(src: string, signal?: AbortSignal): Promise<ExportCanvasTile | null> {
    if (signal?.aborted) {
        return Promise.reject(new DOMException('Export aborted', 'AbortError'));
    }
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        let settled = false;

        const onAbort = () => {
            if (settled) return;
            settled = true;
            cleanup();
            img.src = '';
            reject(new DOMException('Export aborted', 'AbortError'));
        };

        const cleanup = () => {
            img.onload = null;
            img.onerror = null;
            if (signal) signal.removeEventListener('abort', onAbort);
        };

        if (signal) {
            signal.addEventListener('abort', onAbort, { once: true });
        }

        img.onload = () => {
            if (settled) return;
            const finish = () => {
                if (settled) return;
                settled = true;
                cleanup();
                resolve({
                    image: img,
                    width: img.naturalWidth || img.width,
                    height: img.naturalHeight || img.height,
                });
            };
            if (typeof img.decode === 'function') {
                img.decode().then(finish, () => {
                    if (settled) return;
                    settled = true;
                    cleanup();
                    resolve(null);
                });
            } else {
                finish();
            }
        };

        img.onerror = () => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(null);
        };

        img.src = src;
    });
}

async function fetchExportTileBitmap(src: string, signal?: AbortSignal): Promise<ExportCanvasTile | null> {
    if (signal?.aborted) {
        throw new DOMException('Export aborted', 'AbortError');
    }
    if (typeof fetch === 'function' && typeof createImageBitmap === 'function') {
        try {
            const resp = await fetch(src, { mode: 'cors', signal });
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (signal?.aborted) {
                throw new DOMException('Export aborted', 'AbortError');
            }
            const bitmap = await createImageBitmap(blob);
            return {
                image: bitmap,
                width: bitmap.width,
                height: bitmap.height,
                close: () => bitmap.close(),
            };
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
                throw err;
            }
            // Fall back to <img> element loading when fetch/createImageBitmap is blocked by scheme or CORS quirks.
        }
    }
    return loadHtmlImageFallback(src, signal);
}

async function runWithConcurrency<T>(
    items: readonly T[],
    concurrency: number,
    worker: (item: T) => Promise<void>,
    signal?: AbortSignal,
): Promise<void> {
    if (items.length === 0) return;
    let index = 0;
    const count = Math.min(Math.max(1, concurrency), items.length);
    const workers = Array.from({ length: count }, async () => {
        while (index < items.length) {
            if (signal?.aborted) throw new DOMException('Export aborted', 'AbortError');
            const current = items[index++];
            await worker(current);
        }
    });
    await Promise.all(workers);
}

function drawOrientedImage(
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    rotation: QuarterTurn,
    flipX: boolean,
): void {
    if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) return;
    ctx.save();
    if (flipX) {
        switch (rotation) {
            case 1:
                ctx.translate(dx + dw, dy + dh);
                ctx.rotate(Math.PI / 2);
                ctx.scale(-1, 1);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dh, dw);
                break;
            case 2:
                ctx.translate(dx, dy + dh);
                ctx.rotate(Math.PI);
                ctx.scale(-1, 1);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
                break;
            case 3:
                ctx.translate(dx, dy);
                ctx.rotate(-Math.PI / 2);
                ctx.scale(-1, 1);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dh, dw);
                break;
            default:
                ctx.translate(dx + dw, dy);
                ctx.scale(-1, 1);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
                break;
        }
    } else {
        switch (rotation) {
            case 1:
                ctx.translate(dx + dw, dy);
                ctx.rotate(Math.PI / 2);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dh, dw);
                break;
            case 2:
                ctx.translate(dx + dw, dy + dh);
                ctx.rotate(Math.PI);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);
                break;
            case 3:
                ctx.translate(dx, dy + dh);
                ctx.rotate(-Math.PI / 2);
                ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dh, dw);
                break;
            default:
                ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
                break;
        }
    }
    ctx.restore();
}

function renderGridTile(
    ctx: CanvasRenderingContext2D,
    worldProjection: Projection2D,
    tileW: number,
    tileH: number,
    uiScale: number,
    grid: GridSettings,
    gridSpec: GridSpec | null,
    targetLayer: GridLayer,
): void {
    if (!gridSpec || !grid.enabled || grid.layer !== targetLayer) return;

    const pxPerMm = worldProjection.getScale();
    const originScreen = worldProjection.toScreen(0, 0);
    const topLeft = worldProjection.toLocal(0, 0);
    const bottomRight = worldProjection.toLocal(tileW, tileH);
    const minX = Math.min(topLeft.x, bottomRight.x);
    const maxX = Math.max(topLeft.x, bottomRight.x);
    const minY = Math.min(topLeft.y, bottomRight.y);
    const maxY = Math.max(topLeft.y, bottomRight.y);
    if (![minX, maxX, minY, maxY].every(Number.isFinite)) return;

    const majorStartX = Math.floor(minX / gridSpec.majorStepMm);
    const majorEndX = Math.ceil(maxX / gridSpec.majorStepMm);
    const majorStartY = Math.floor(minY / gridSpec.majorStepMm);
    const majorEndY = Math.ceil(maxY / gridSpec.majorStepMm);
    const maxMajorLines = Math.max(256, Math.ceil(Math.max(tileW, tileH) / 16));
    if (majorEndX - majorStartX > maxMajorLines || majorEndY - majorStartY > maxMajorLines) return;

    const baseAlpha = Math.max(0.05, Math.min(1, grid.opacity));
    const majorAlpha = baseAlpha * gridSpec.majorAlphaFactor;
    const minorAlpha = baseAlpha * gridSpec.minorAlphaFactor;
    const majorWidth = Math.max(1, Math.round(uiScale));
    const minorWidth = Math.max(1, Math.round(uiScale * 0.6));
    const alignCoord = (coord: number, w: number) => {
        const rounded = Math.round(coord);
        return (w & 1) === 1 ? rounded + 0.5 : rounded;
    };

    const hasMinor = gridSpec.minorStepMm !== null && minorAlpha > 0.005;
    let minorStartX = 0;
    let minorEndX = -1;
    let minorStartY = 0;
    let minorEndY = -1;
    if (hasMinor && gridSpec.minorStepMm !== null) {
        minorStartX = Math.floor(minX / gridSpec.minorStepMm);
        minorEndX = Math.ceil(maxX / gridSpec.minorStepMm);
        minorStartY = Math.floor(minY / gridSpec.minorStepMm);
        minorEndY = Math.ceil(maxY / gridSpec.minorStepMm);
    }
    const maxMinorLines = Math.max(512, Math.ceil(Math.max(tileW, tileH) / 4));
    const renderMinor = hasMinor
        && minorEndX - minorStartX <= maxMinorLines
        && minorEndY - minorStartY <= maxMinorLines;

    ctx.save();
    if (grid.style === 'solid' || grid.style === 'dashed') {
        const majorPeriod = Math.max(8, Math.round(12 * uiScale));
        const minorPeriod = Math.max(6, Math.round(8 * uiScale));

        if (renderMinor && gridSpec.minorStepMm !== null) {
            ctx.strokeStyle = grid.color;
            ctx.globalAlpha = minorAlpha;
            ctx.lineWidth = minorWidth;
            if (grid.style === 'dashed') {
                const dash = minorPeriod * 0.6;
                ctx.setLineDash([dash, minorPeriod - dash]);
                ctx.lineDashOffset = -originScreen.y;
            }
            ctx.beginPath();
            for (let ix = minorStartX; ix <= minorEndX; ix++) {
                if (ix % gridSpec.subdivisions === 0) continue;
                const sx = alignCoord(originScreen.x + ix * gridSpec.minorStepMm * pxPerMm, minorWidth);
                ctx.moveTo(sx, 0);
                ctx.lineTo(sx, tileH);
            }
            ctx.stroke();

            if (grid.style === 'dashed') {
                ctx.lineDashOffset = -originScreen.x;
            }
            ctx.beginPath();
            for (let iy = minorStartY; iy <= minorEndY; iy++) {
                if (iy % gridSpec.subdivisions === 0) continue;
                const sy = alignCoord(originScreen.y + iy * gridSpec.minorStepMm * pxPerMm, minorWidth);
                ctx.moveTo(0, sy);
                ctx.lineTo(tileW, sy);
            }
            ctx.stroke();
        }

        ctx.strokeStyle = grid.color;
        ctx.globalAlpha = majorAlpha;
        ctx.lineWidth = majorWidth;
        if (grid.style === 'dashed') {
            const dash = majorPeriod * 0.6;
            ctx.setLineDash([dash, majorPeriod - dash]);
            ctx.lineDashOffset = -originScreen.y;
        }
        ctx.beginPath();
        for (let ix = majorStartX; ix <= majorEndX; ix++) {
            const sx = alignCoord(originScreen.x + ix * gridSpec.majorStepMm * pxPerMm, majorWidth);
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, tileH);
        }
        ctx.stroke();

        if (grid.style === 'dashed') {
            ctx.lineDashOffset = -originScreen.x;
        }
        ctx.beginPath();
        for (let iy = majorStartY; iy <= majorEndY; iy++) {
            const sy = alignCoord(originScreen.y + iy * gridSpec.majorStepMm * pxPerMm, majorWidth);
            ctx.moveTo(0, sy);
            ctx.lineTo(tileW, sy);
        }
        ctx.stroke();
    } else {
        ctx.fillStyle = grid.color;
        const minorCount = renderMinor ? (minorEndX - minorStartX + 1) * (minorEndY - minorStartY + 1) : 0;
        const maxMinorDots = Math.max(3500, Math.ceil((tileW * tileH) / 64));
        if (renderMinor && gridSpec.minorStepMm !== null && minorCount <= maxMinorDots) {
            ctx.globalAlpha = minorAlpha;
            const half = minorWidth * 0.5;
            for (let ix = minorStartX; ix <= minorEndX; ix++) {
                const isMajorX = ix % gridSpec.subdivisions === 0;
                const sx = alignCoord(originScreen.x + ix * gridSpec.minorStepMm * pxPerMm, minorWidth);
                for (let iy = minorStartY; iy <= minorEndY; iy++) {
                    if (isMajorX && iy % gridSpec.subdivisions === 0) continue;
                    const sy = alignCoord(originScreen.y + iy * gridSpec.minorStepMm * pxPerMm, minorWidth);
                    ctx.fillRect(sx - half, sy - half, minorWidth, minorWidth);
                }
            }
        }
        ctx.globalAlpha = majorAlpha;
        const arm = Math.max(2, Math.round(2.5 * uiScale));
        const halfThick = majorWidth * 0.5;
        for (let ix = majorStartX; ix <= majorEndX; ix++) {
            const sx = alignCoord(originScreen.x + ix * gridSpec.majorStepMm * pxPerMm, majorWidth);
            for (let iy = majorStartY; iy <= majorEndY; iy++) {
                const sy = alignCoord(originScreen.y + iy * gridSpec.majorStepMm * pxPerMm, majorWidth);
                ctx.fillRect(sx - arm, sy - halfThick, arm * 2, majorWidth);
                ctx.fillRect(sx - halfThick, sy - arm, majorWidth, arm * 2);
            }
        }
    }
    ctx.restore();
}

function renderScaleBarOverlay(
    ctx: CanvasRenderingContext2D,
    totalW: number,
    totalH: number,
    tileX: number,
    tileY: number,
    tileW: number,
    tileH: number,
    pxPerMm: number,
    uiScale: number,
    label: string,
    barWidthPx: number,
): void {
    const margin = Math.round(12 * uiScale);
    const padX = Math.round(7 * uiScale);
    const padY = Math.round(5 * uiScale);
    const fontSize = Math.round(11 * uiScale);
    const barGap = Math.round(3 * uiScale);
    const tickH = Math.round(7 * uiScale);
    const lineThick = Math.max(1.5, Math.round(2 * uiScale));
    const safeBarW = Math.max(12, Math.round(barWidthPx));

    ctx.save();
    ctx.font = `600 ${fontSize}px Arial, sans-serif`;
    const textW = Math.ceil(ctx.measureText(label).width);
    const boxW = Math.max(safeBarW, textW) + padX * 2;
    const boxH = padY * 2 + fontSize + barGap + tickH;
    const boxX = margin;
    const boxY = totalH - margin - boxH;
    if (boxX < 0 || boxY < 0 || boxX + boxW < tileX || boxX > tileX + tileW || boxY + boxH < tileY || boxY > tileY + tileH) {
        ctx.restore();
        return;
    }

    ctx.translate(-tileX, -tileY);

    // Translucent pill background matching in-app .scaleBarBox
    const r = Math.round(8 * uiScale);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
    ctx.lineWidth = Math.max(1, Math.round(uiScale));
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, r);
    ctx.fill();
    ctx.stroke();

    // Label
    ctx.fillStyle = '#f1f5f9';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(label, boxX + boxW / 2, boxY + padY);

    // Tick bar graphic
    const barLeft = boxX + (boxW - safeBarW) / 2;
    const barBottom = boxY + boxH - padY;
    const barTop = barBottom - tickH;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(barLeft, barTop, lineThick, tickH);
    ctx.fillRect(barLeft + safeBarW - lineThick, barTop, lineThick, tickH);
    ctx.fillRect(barLeft, barBottom - lineThick, safeBarW, lineThick);

    ctx.restore();
}

function getSuggestedTypes(format: ExportImageFormat) {
    if (format === 'png') {
        return [{ description: 'PNG Image', accept: { 'image/png': ['.png'] } }];
    }
    return [{ description: 'JPEG Image', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } }];
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, 1000);
}

function drawPolygonPath(ctx: CanvasRenderingContext2D, points: readonly { x: number; y: number }[], proj: Projection2D): void {
    if (points.length === 0) return;
    const p0 = proj.toScreen(points[0].x, points[0].y);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < points.length; i++) {
        const pt = proj.toScreen(points[i].x, points[i].y);
        ctx.lineTo(pt.x, pt.y);
    }
    ctx.closePath();
}

export async function runTiledExport(options: TiledExportOptions): Promise<TiledExportResult> {
    const dims = computeExportDimensions(options.rect, options.pxPerMm);
    if (dims.width <= 0 || dims.height <= 0) {
        throw new Error('Invalid export dimensions');
    }

    const totalW = dims.width;
    const totalH = dims.height;
    const pxPerMm = options.pxPerMm;
    const uiScale = computeExportUiScale(totalW, totalH);
    const { maxTileWidth, stripHeight } = chooseExportStripGeometry(totalW, totalH);
    const strips = planExportStrips(totalW, totalH, maxTileWidth, stripHeight);
    const signal = options.signal;

    const fullWorldProj = new AffineProjection2D();
    fullWorldProj.set(pxPerMm, -options.rect.x1 * pxPerMm, -options.rect.y1 * pxPerMm, totalW, totalH, 0, false);

    interface VisibleTileJob {
        i: number;
        j: number;
        src: string;
        destLeft: number;
        destTop: number;
        destWidth: number;
        destHeight: number;
    }

    interface NodeTilePlan {
        chipProj: AffineProjection2D;
        tileProj: AffineProjection2D;
        clipRect: ReturnType<typeof computeChipScreenRect>;
        zoom: number;
        baseFolder: string;
        preparedMasks: ReturnType<typeof prepareMaskPolygons>;
        hasMasks: boolean;
        visibleJobs: VisibleTileJob[];
    }

    const computeNodeTilePlan = (
        node: ChipNode,
        worldProj: Projection2D,
        viewW: number,
        viewH: number,
        xVertices: number[],
        yVertices: number[],
    ): NodeTilePlan | null => {
        const chipProjLocal = new AffineProjection2D();
        chipProjLocal.composeFrom(worldProj, node.transform, viewW, viewH);
        const tileProjLocal = new AffineProjection2D();
        tileProjLocal.set(
            snapNearPowerOfTwo(chipProjLocal.scale * node.chipScale.mmPerPixel),
            chipProjLocal.tx,
            chipProjLocal.ty,
            viewW,
            viewH,
            chipProjLocal.rotation,
            chipProjLocal.flipX,
        );

        const preparedMasks = prepareMaskPolygons(node.getMaskPolygons());
        const hasMasks = preparedMasks.length > 0;
        const effectiveLocalBounds = hasMasks
            ? computeEffectiveMaskBounds(node.getLocalAABB(), preparedMasks)
            : node.getLocalAABB();
        if (!effectiveLocalBounds) return null;

        const effectiveWorldAABB = node.transform.localAABBToWorld(effectiveLocalBounds);
        if (!worldProj.localAABBInScreen(effectiveWorldAABB)) return null;

        const clipRect = computeChipScreenRect(tileProjLocal, node.chip.width, node.chip.height);
        if (clipRect.width <= 0 || clipRect.height <= 0) return null;

        const zoom = computeTileLevel(tileProjLocal.getZoom(), node.chip.maxLevel);
        const levelData = node.chip.levels[zoom];
        if (!levelData || levelData.xMax <= 0 || levelData.yMax <= 0) return null;

        const targetSize = node.chip.tileSize * Math.pow(2, zoom);
        const baseFolder = node.chip.baseUrl ? node.chip.baseUrl.replace(/\/+$/, '') : '';
        computeTileVertices(tileProjLocal, levelData.xMax, targetSize, true, xVertices);
        computeTileVertices(tileProjLocal, levelData.yMax, targetSize, false, yVertices);

        const visibleJobs: VisibleTileJob[] = [];
        const tileMmSize = targetSize * node.chipScale.mmPerPixel;
        for (let i = 0; i < levelData.xMax; i++) {
            for (let j = 0; j < levelData.yMax; j++) {
                if (hasMasks) {
                    const tileRect = new AABB(
                        i * tileMmSize,
                        j * tileMmSize,
                        Math.min(node.chipScale.widthMm, (i + 1) * tileMmSize),
                        Math.min(node.chipScale.heightMm, (j + 1) * tileMmSize),
                    );
                    if (!rectIntersectsAnyPolygon(tileRect, preparedMasks)) continue;
                }
                const dest = computeTileScreenRect(xVertices, yVertices, i, j, tileProjLocal.rotation);
                if (
                    dest.width <= 0
                    || dest.height <= 0
                    || dest.left > viewW
                    || dest.top > viewH
                    || dest.left + dest.width < 0
                    || dest.top + dest.height < 0
                ) {
                    continue;
                }
                visibleJobs.push({
                    i,
                    j,
                    src: `${baseFolder}/${zoom}/${i}_${j}.jpg`,
                    destLeft: dest.left,
                    destTop: dest.top,
                    destWidth: dest.width,
                    destHeight: dest.height,
                });
            }
        }
        if (visibleJobs.length === 0) return null;
        return {
            chipProj: chipProjLocal,
            tileProj: tileProjLocal,
            clipRect,
            zoom,
            baseFolder,
            preparedMasks,
            hasMasks,
            visibleJobs,
        };
    };

    const prepassX: number[] = [];
    const prepassY: number[] = [];
    const schedule = new ExportTileSchedule();
    for (const node of options.nodes) {
        const plan = computeNodeTilePlan(node, fullWorldProj, totalW, totalH, prepassX, prepassY);
        if (!plan) continue;
        for (const job of plan.visibleJobs) {
            const firstStrip = Math.max(0, Math.min(strips.length - 1, Math.floor(job.destTop / stripHeight)));
            const lastStrip = Math.max(firstStrip, Math.min(strips.length - 1, Math.floor((job.destTop + job.destHeight - 1e-6) / stripHeight)));
            schedule.recordUsage(job.src, firstStrip, lastStrip);
        }
    }
    const completedTileUrls = new Set<string>();
    let totalTiles = schedule.totalTiles;

    const notify = (
        phase: TiledExportProgress['phase'],
        completedStrips: number,
        message: string,
    ) => {
        options.onProgress?.({
            phase,
            downloadedTiles: completedTileUrls.size,
            totalTiles: Math.max(totalTiles, completedTileUrls.size),
            completedStrips,
            totalStrips: strips.length,
            message,
        });
    };

    // Prompt user for save location while user activation is fresh when supported.
    let fileWritable: FileSystemWritableLike | null = null;
    const pickerWin = window as SaveFilePickerWindow;
    if (typeof pickerWin.showSaveFilePicker === 'function') {
        notify('picking', 0, 'Choosing save location...');
        try {
            const handle = await pickerWin.showSaveFilePicker({
                suggestedName: options.fileName,
                types: getSuggestedTypes(options.format),
            });
            fileWritable = await handle.createWritable();
        } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
                return {
                    cancelled: true,
                    width: totalW,
                    height: totalH,
                    bytesWritten: 0,
                    usedFileStream: false,
                };
            }
            // Fall back to Blob download if File System Access API is blocked/unsupported.
            fileWritable = null;
        }
    }

    if (signal?.aborted) {
        if (fileWritable?.abort) await fileWritable.abort().catch(() => {});
        throw new DOMException('Export aborted', 'AbortError');
    }

    const worker = new Worker(new URL('./ExportEncoderWorker.ts', import.meta.url));
    const mainTileCache = getDefaultTileCache();
    const exportBudgetBytes = Math.min(128 * 1024 * 1024, detectTileCacheBudget().maxBytes);
    const tilePool = new ExportTilePool<ExportCanvasTile>({
        schedule,
        maxBytes: exportBudgetBytes,
        getBorrowed: (src: string) => {
            const entry = mainTileCache.getCached(src);
            if (!entry || !entry.loaded || !entry.img) return null;
            return {
                image: entry.img,
                width: entry.img.naturalWidth || entry.img.width,
                height: entry.img.naturalHeight || entry.img.height,
            };
        },
        fetchTile: fetchExportTileBitmap,
    });
    const chunks: Uint8Array[] = [];
    let bytesWritten = 0;
    let writeChain: Promise<void> = Promise.resolve();
    let workerError: Error | null = null;

    let readyResolve: (() => void) | null = null;
    let ackResolve: (() => void) | null = null;
    let doneResolve: (() => void) | null = null;
    let failReject: ((err: Error) => void) | null = null;

    const waitUntil = (assign: (res: () => void) => void): Promise<void> =>
        new Promise((resolve, reject) => {
            if (workerError) {
                reject(workerError);
                return;
            }
            assign(resolve);
            failReject = reject;
        });

    worker.onmessage = (ev: MessageEvent<{ type: string; buffer?: ArrayBuffer; message?: string }>) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === 'chunk' && msg.buffer) {
            const arr = new Uint8Array(msg.buffer);
            bytesWritten += arr.byteLength;
            if (fileWritable) {
                writeChain = writeChain.then(() => fileWritable.write(arr));
            } else {
                chunks.push(arr);
            }
            return;
        }
        if (msg.type === 'ready') {
            readyResolve?.();
            readyResolve = null;
            return;
        }
        if (msg.type === 'ack') {
            ackResolve?.();
            ackResolve = null;
            return;
        }
        if (msg.type === 'done') {
            doneResolve?.();
            doneResolve = null;
            return;
        }
        if (msg.type === 'error') {
            workerError = new Error(msg.message || 'Image encoder failed');
            failReject?.(workerError);
            failReject = null;
        }
    };

    worker.onerror = (ev: ErrorEvent) => {
        workerError = new Error(ev.message || 'Export worker crashed');
        failReject?.(workerError);
        failReject = null;
    };

    const gridSettings = options.viewSettings.grid;
    const gridScale = 1;
    const gridSpec = options.includeGrid ? computeGridSpec(pxPerMm, gridScale, gridSettings) : null;
    const hasScaleBar = options.includeScaleBar
        && options.nodes.length > 0
        && createScaleHelper(options.nodes).hasPhysicalScale();
    const scaleBarMetrics = hasScaleBar ? computeScaleBar(pxPerMm, uiScale, 128) : null;

    const tileCanvas = document.createElement('canvas');
    const tileCtx = tileCanvas.getContext('2d', { willReadFrequently: true });
    if (!tileCtx) {
        worker.terminate();
        throw new Error('Failed to create offscreen 2D canvas context');
    }

    try {
        const readyPromise = waitUntil(res => {
            readyResolve = res;
        });
        worker.postMessage({
            type: 'init',
            format: options.format,
            width: totalW,
            height: totalH,
            quality: options.quality,
            pxPerMm,
            transparent: options.format === 'png' && options.transparent,
        });
        await readyPromise;

        const tileWorldProj = new AffineProjection2D();
        const xVertices: number[] = [];
        const yVertices: number[] = [];

        for (let sIdx = 0; sIdx < strips.length; sIdx++) {
            if (signal?.aborted) {
                throw new DOMException('Export aborted', 'AbortError');
            }
            const strip = strips[sIdx];
            notify('rendering', sIdx, `Rendering strip ${sIdx + 1} / ${strips.length} (${totalW} × ${totalH})`);

            const expectedStripBytes = totalW * 4 * strip.height;
            const singleTileStrip = strip.tiles.length === 1;
            const stripBuffer = singleTileStrip ? null : new Uint8Array(expectedStripBytes);
            let singleTileTransfer: ArrayBuffer | null = null;

            for (const tile of strip.tiles) {
                if (signal?.aborted) {
                    throw new DOMException('Export aborted', 'AbortError');
                }
                const tileW = tile.width;
                const tileH = strip.height;
                if (tileCanvas.width !== tileW || tileCanvas.height !== tileH) {
                    tileCanvas.width = tileW;
                    tileCanvas.height = tileH;
                }

                tileWorldProj.set(
                    pxPerMm,
                    -options.rect.x1 * pxPerMm - tile.x,
                    -options.rect.y1 * pxPerMm - strip.y,
                    tileW,
                    tileH,
                    0,
                    false,
                );

                // Background
                if (options.format === 'png' && options.transparent) {
                    tileCtx.clearRect(0, 0, tileW, tileH);
                } else {
                    tileCtx.fillStyle = options.viewSettings.backgroundColor || '#000000';
                    tileCtx.fillRect(0, 0, tileW, tileH);
                }

                // Background Grid
                if (options.includeGrid && gridSpec) {
                    renderGridTile(tileCtx, tileWorldProj, tileW, tileH, gridScale, gridSettings, gridSpec, 'background');
                }

                // Chips
                for (const node of options.nodes) {
                    const plan = computeNodeTilePlan(node, tileWorldProj, tileW, tileH, xVertices, yVertices);
                    if (!plan) continue;
                    const { chipProj, tileProj, clipRect, zoom, baseFolder, preparedMasks, hasMasks, visibleJobs } = plan;

                    const resolvedImages = new Map<string, LoadedTileResult>();
                    const uniqueSrcs = Array.from(new Set(visibleJobs.map(job => job.src)));
                    await runWithConcurrency(uniqueSrcs, 6, async src => {
                        const wasCompleted = completedTileUrls.has(src);
                        const acquired = await tilePool.acquire(src, sIdx, signal);
                        if (acquired) {
                            resolvedImages.set(src, { tile: acquired.resource });
                        }
                        if (!wasCompleted) {
                            completedTileUrls.add(src);
                            if (completedTileUrls.size > totalTiles) {
                                totalTiles = completedTileUrls.size;
                            }
                            notify('downloading', sIdx, `Downloading tiles (${completedTileUrls.size} / ${totalTiles})`);
                        }
                    }, signal);

                    // Fallback lookup for any failed tile
                    const fallbackJobs = visibleJobs.filter(job => !resolvedImages.has(job.src));
                    if (fallbackJobs.length > 0) {
                        await runWithConcurrency(fallbackJobs, 4, async job => {
                            for (let k = 1; zoom + k <= node.chip.maxLevel; k++) {
                                const fallbackZoom = zoom + k;
                                const scale = Math.pow(2, k);
                                const parentX = Math.floor(job.i / scale);
                                const parentY = Math.floor(job.j / scale);
                                const fbSrc = `${baseFolder}/${fallbackZoom}/${parentX}_${parentY}.jpg`;
                                const acquired = await tilePool.acquire(fbSrc, sIdx, signal);
                                if (acquired) {
                                    const srcPixelSize = node.chip.tileSize / scale;
                                    resolvedImages.set(job.src, {
                                        tile: acquired.resource,
                                        cropX: (job.i - parentX * scale) * srcPixelSize,
                                        cropY: (job.j - parentY * scale) * srcPixelSize,
                                        cropW: srcPixelSize,
                                        cropH: srcPixelSize,
                                    });
                                    break;
                                }
                            }
                        }, signal);
                    }

                    tileCtx.save();
                    tileCtx.beginPath();
                    tileCtx.rect(clipRect.left, clipRect.top, clipRect.width, clipRect.height);
                    tileCtx.clip();

                    if (hasMasks) {
                        tileCtx.beginPath();
                        for (const poly of preparedMasks) {
                            drawPolygonPath(tileCtx, poly.points, chipProj);
                        }
                        tileCtx.clip('nonzero');
                    }

                    for (const job of visibleJobs) {
                        const resolved = resolvedImages.get(job.src);
                        if (!resolved) continue;
                        const tileRes = resolved.tile;
                        const sx = resolved.cropX ?? 0;
                        const sy = resolved.cropY ?? 0;
                        const sw = resolved.cropW ?? tileRes.width;
                        const sh = resolved.cropH ?? tileRes.height;
                        drawOrientedImage(
                            tileCtx,
                            tileRes.image,
                            sx,
                            sy,
                            sw,
                            sh,
                            job.destLeft,
                            job.destTop,
                            job.destWidth,
                            job.destHeight,
                            tileProj.rotation,
                            tileProj.flipX,
                        );
                    }

                    tileCtx.restore();
                }

                // Annotations
                if (options.includeAnnotations) {
                    const tileTopLeftWorld = tileWorldProj.toLocal(0, 0);
                    const tileBottomRightWorld = tileWorldProj.toLocal(tileW, tileH);
                    const tileWorldMinX = Math.min(tileTopLeftWorld.x, tileBottomRightWorld.x);
                    const tileWorldMaxX = Math.max(tileTopLeftWorld.x, tileBottomRightWorld.x);
                    const tileWorldMinY = Math.min(tileTopLeftWorld.y, tileBottomRightWorld.y);
                    const tileWorldMaxY = Math.max(tileTopLeftWorld.y, tileBottomRightWorld.y);

                    for (const polyline of options.polylines) {
                        const pts = polyline.getPoints();
                        if (pts.length === 0) continue;
                        const lineWidthPx = Math.max(0, polyline.style.lineWidth);
                        const padMm = tileWorldProj.sizeToLocal(lineWidthPx + 4);
                        const box = polyline.getLocalAABB();
                        if (
                            box.x2 + padMm < tileWorldMinX
                            || box.x1 - padMm > tileWorldMaxX
                            || box.y2 + padMm < tileWorldMinY
                            || box.y1 - padMm > tileWorldMaxY
                        ) {
                            continue;
                        }

                        tileCtx.save();
                        tileCtx.beginPath();
                        const p0 = tileWorldProj.toScreen(pts[0].x, pts[0].y);
                        tileCtx.moveTo(p0.x, p0.y);
                        for (let i = 1; i < pts.length; i++) {
                            const pt = tileWorldProj.toScreen(pts[i].x, pts[i].y);
                            tileCtx.lineTo(pt.x, pt.y);
                        }
                        if (polyline.style.closed && pts.length >= 3) {
                            tileCtx.closePath();
                        }
                        if (polyline.style.fill && alphaOf(polyline.style.fillColor) > 0) {
                            tileCtx.fillStyle = polyline.style.fillString;
                            tileCtx.fill();
                        }
                        if (polyline.style.stroke && alphaOf(polyline.style.strokeColor) > 0 && lineWidthPx > 0) {
                            tileCtx.strokeStyle = polyline.style.strokeString;
                            tileCtx.lineWidth = lineWidthPx;
                            tileCtx.lineJoin = 'round';
                            tileCtx.lineCap = 'round';
                            tileCtx.stroke();
                        }
                        tileCtx.restore();
                    }

                    for (const text of options.texts) {
                        const alpha = alphaOf(text.color) / 255;
                        if (alpha <= 0) continue;
                        const fontSizePx = text.fontSize * pxPerMm;
                        if (fontSizePx < 3) continue;

                        const lines = splitTextLines(text.displayText);
                        tileCtx.save();
                        tileCtx.font = `${fontSizePx}px Arial`;
                        let maxLineW = 0;
                        for (const line of lines) {
                            const m = tileCtx.measureText(line);
                            if (m.width > maxLineW) maxLineW = m.width;
                        }
                        const totalTextH = fontSizePx * lines.length;
                        const halfWmm = (maxLineW * 0.5 + fontSizePx * 0.5) / pxPerMm;
                        const halfHmm = (totalTextH * 0.5 + fontSizePx * 0.5) / pxPerMm;
                        if (
                            text.x + halfWmm < tileWorldMinX
                            || text.x - halfWmm > tileWorldMaxX
                            || text.y + halfHmm < tileWorldMinY
                            || text.y - halfHmm > tileWorldMaxY
                        ) {
                            tileCtx.restore();
                            continue;
                        }

                        const pos = tileWorldProj.toScreen(text.x, text.y);
                        const strokeAlpha = 0.92 * Math.pow(alpha, 1.5);
                        const strokeWidth = computeExportTextStrokeWidth(fontSizePx);

                        tileCtx.translate(pos.x, pos.y);
                        if (tileWorldProj.getRotation() !== 0) {
                            tileCtx.rotate(quarterTurnToRadians(tileWorldProj.getRotation()));
                        }
                        tileCtx.textAlign = 'center';
                        tileCtx.textBaseline = 'middle';
                        tileCtx.lineJoin = 'round';
                        tileCtx.miterLimit = 2;

                        const startY = -((lines.length - 1) * fontSizePx) * 0.5;
                        for (let i = 0; i < lines.length; i++) {
                            const ly = startY + i * fontSizePx;
                            if (strokeAlpha > 0.001 && strokeWidth > 0) {
                                tileCtx.strokeStyle = `rgba(0, 0, 0, ${strokeAlpha})`;
                                tileCtx.lineWidth = strokeWidth;
                                tileCtx.strokeText(lines[i], 0, ly);
                            }
                            tileCtx.fillStyle = text.colorString;
                            tileCtx.fillText(lines[i], 0, ly);
                        }

                        if (text.link) {
                            const underlineY = totalTextH * 0.5;
                            tileCtx.strokeStyle = text.colorString;
                            tileCtx.lineWidth = 2;
                            tileCtx.beginPath();
                            tileCtx.moveTo(-maxLineW * 0.5, underlineY);
                            tileCtx.lineTo(maxLineW * 0.5, underlineY);
                            tileCtx.stroke();
                        }

                        tileCtx.restore();
                    }
                }

                // Foreground Grid
                if (options.includeGrid && gridSpec) {
                    renderGridTile(tileCtx, tileWorldProj, tileW, tileH, gridScale, gridSettings, gridSpec, 'foreground');
                }

                // Scale Bar Overlay
                if (scaleBarMetrics) {
                    renderScaleBarOverlay(
                        tileCtx,
                        totalW,
                        totalH,
                        tile.x,
                        strip.y,
                        tileW,
                        tileH,
                        pxPerMm,
                        uiScale,
                        scaleBarMetrics.label,
                        scaleBarMetrics.widthCssPx * uiScale,
                    );
                }

                // Copy tile pixels into strip buffer row-by-row (or transfer full block when single tile).
                const imgData = tileCtx.getImageData(0, 0, tileW, tileH);
                const tileData = imgData.data;
                if (singleTileStrip) {
                    singleTileTransfer = (tileData.byteOffset === 0 && tileData.byteLength === expectedStripBytes)
                        ? tileData.buffer
                        : tileData.slice().buffer;
                } else {
                    const tileRowBytes = tileW * 4;
                    const stripRowBytes = totalW * 4;
                    const destColOffset = tile.x * 4;
                    for (let r = 0; r < tileH; r++) {
                        const srcStart = r * tileRowBytes;
                        stripBuffer.set(
                            tileData.subarray(srcStart, srcStart + tileRowBytes),
                            r * stripRowBytes + destColOffset,
                        );
                    }
                }
            }

            // Eagerly dispose one-shot tiles and tiles whose last strip just completed.
            tilePool.releaseAfterStrip(sIdx);

            // Send completed strip to encoder worker (await ack for backpressure).
            const transferBuffer = singleTileTransfer || stripBuffer.buffer;
            const ackPromise = waitUntil(res => {
                ackResolve = res;
            });
            worker.postMessage(
                { type: 'strip', rgba: transferBuffer, rows: strip.height },
                [transferBuffer],
            );
            await ackPromise;
            await writeChain;
            notify('encoding', sIdx + 1, `Encoded strip ${sIdx + 1} / ${strips.length}`);
        }

        notify('saving', strips.length, 'Finalizing image file...');
        const donePromise = waitUntil(res => {
            doneResolve = res;
        });
        worker.postMessage({ type: 'finish' });
        await donePromise;
        await writeChain;

        if (fileWritable) {
            await fileWritable.close();
        } else {
            const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
            const blobParts = chunks.map(chunk => {
                const ab = new ArrayBuffer(chunk.byteLength);
                new Uint8Array(ab).set(chunk);
                return ab;
            });
            triggerBlobDownload(new Blob(blobParts, { type: mime }), options.fileName);
        }

        return {
            cancelled: false,
            width: totalW,
            height: totalH,
            bytesWritten,
            usedFileStream: !!fileWritable,
        };
    } catch (err) {
        worker.postMessage({ type: 'cancel' });
        if (fileWritable?.abort) {
            await fileWritable.abort(err).catch(() => {});
        }
        throw err;
    } finally {
        tilePool.dispose();
        worker.terminate();
        tileCanvas.width = 0;
        tileCanvas.height = 0;
    }
}
