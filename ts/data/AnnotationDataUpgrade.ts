import type { Annotation, AnnotationChipInstance, AnnotationData, AnnotationMask, AnnotationMaskPoint } from "./Annotation";
import { ANNOTATION_DATA_VERSION } from "./AnnotationVersion";
import type { ChipScale } from "../scene/ChipScale";
import { CHIP_SCALE_EPSILON, ChipTransform, normalizeChipScale, normalizeQuarterTurns, QuarterTurn } from "../scene/ChipTransform";
import { normalizeTextAnchor } from "../editable/TextLayout";
import { AABB } from "../util/AABB";
import { roundSignificant } from "../util/PhysicalUnit";

type JsonObject = { [key: string]: any };

export const LEGACY_SCREEN_REF_WIDTH = 1600;
export const LEGACY_SCREEN_REF_HEIGHT = 900;

export interface AnnotationUpgradeContext {
    chipScale?: ChipScale;
    chipName?: string;
}

type Upgrade = (data: JsonObject, context: AnnotationUpgradeContext) => JsonObject;

const LEGACY_COLORS: { [name: string]: { r: number; g: number; b: number } } = {
    red: { r: 255, g: 0, b: 0 },
    green: { r: 0, g: 255, b: 0 },
    blue: { r: 0, g: 0, b: 255 },
    cyan: { r: 0, g: 255, b: 255 },
    purple: { r: 255, g: 0, b: 255 },
    yellow: { r: 255, g: 255, b: 0 },
    orange: { r: 255, g: 127, b: 0 },
    gray: { r: 127, g: 127, b: 127 },
    white: { r: 255, g: 255, b: 255 },
};

const LEGACY_ALPHAS: { [name: string]: number } = {
    "15": 0.15,
    "25": 0.25,
    "50": 0.50,
    "75": 0.75,
    "100": 1.00,
};

function legacyColor(name: string): { r: number; g: number; b: number } {
    return LEGACY_COLORS[name] || LEGACY_COLORS.white;
}

function legacyAlpha(name: string): number {
    return LEGACY_ALPHAS[name] === undefined ? 1 : LEGACY_ALPHAS[name];
}

function packRgba(color: JsonObject, alpha: number): number {
    return (((color.r & 0xff) << 24) | ((gOrZero(color)) << 16) | ((color.b & 0xff) << 8) | Math.round(alpha * 255)) >>> 0;
}

function gOrZero(color: JsonObject): number {
    return color.g & 0xff;
}

const upgradeV1ToV2: Upgrade = data => ({
    version: 2,
    polylines: (data.polylines || []).map((polyline: JsonObject) => ({
        points: polyline.points,
        closed: polyline.closed,
        lineWidth: polyline.lineWidth,
        fill: polyline.fill,
        fillColor: packRgba(legacyColor(polyline.fillColorName), legacyAlpha(polyline.fillAlphaName)),
        stroke: polyline.stroke,
        strokeColor: packRgba(legacyColor(polyline.strokeColorName), legacyAlpha(polyline.strokeAlphaName)),
    })),
    texts: (data.texts || []).map((text: JsonObject) => ({
        text: text.text,
        color: packRgba(legacyColor(text.colorName), legacyAlpha(text.alphaName)),
        fontSize: text.fontSize,
        x: text.x,
        y: text.y,
        multiline: !!text.multiline,
    })),
});

const upgradeV2ToV3: Upgrade = (data, { chipScale }) => {
    if (!chipScale || !Number.isFinite(chipScale.mmPerPixel) || !(chipScale.mmPerPixel > 0)) {
        throw new Error("Missing chipScale when upgrading annotation data from v2 to v3");
    }
    const scale = chipScale.mmPerPixel;
    return {
        version: 3,
        w: chipScale.widthMm,
        h: chipScale.heightMm,
        polylines: (data.polylines || []).map((polyline: JsonObject) => ({
            ...polyline,
            points: (polyline.points || []).map((pt: JsonObject) => ({
                x: (pt.x || 0) * scale,
                y: (pt.y || 0) * scale,
            })),
            lineWidth: {
                onScreen: polyline.lineWidth ? polyline.lineWidth.onScreen || 0 : 0,
                onCanvas: polyline.lineWidth ? (polyline.lineWidth.onCanvas || 0) * scale : 0,
            },
        })),
        texts: (data.texts || []).map((text: JsonObject) => ({
            ...text,
            x: (text.x || 0) * scale,
            y: (text.y || 0) * scale,
            fontSize: {
                onScreen: text.fontSize ? text.fontSize.onScreen || 0 : 0,
                onCanvas: text.fontSize ? (text.fontSize.onCanvas || 0) * scale : 0,
            },
        })),
    };
};

function normalizeChipEntry(entry: unknown): AnnotationChipInstance | null {
    if (typeof entry === "string") {
        const chip = entry.trim();
        return chip ? { chip, x: 0, y: 0, rotation: 0 } : null;
    }
    if (!entry || typeof entry !== "object") return null;
    const obj = entry as JsonObject;
    const rawChip = typeof obj.chip === "string" ? obj.chip : (typeof obj.chipName === "string" ? obj.chipName : "");
    const chip = rawChip.trim();
    if (!chip) return null;
    const rawRot = typeof obj.rotation === "number" && Number.isFinite(obj.rotation) ? Math.round(obj.rotation) : 0;
    let rotation = (((rawRot % 4) + 4) % 4) as QuarterTurn;
    let flipX = !!obj.flipX;
    if (obj.flipY) {
        rotation = (((2 - rotation) % 4 + 4) % 4) as QuarterTurn;
        flipX = !flipX;
    }
    const instance: AnnotationChipInstance = {
        chip,
        x: typeof obj.x === "number" && Number.isFinite(obj.x) ? obj.x : 0,
        y: typeof obj.y === "number" && Number.isFinite(obj.y) ? obj.y : 0,
        rotation,
    };
    const scale = normalizeChipScale(obj.scale);
    if (Math.abs(scale - 1) > CHIP_SCALE_EPSILON) instance.scale = scale;
    if (flipX) instance.flipX = true;
    if (obj.fixed) instance.fixed = true;
    if (obj.listed === false) instance.listed = false;
    const masks = normalizeMaskList(obj.masks);
    if (masks) instance.masks = masks;
    if (typeof obj.w === "number" && Number.isFinite(obj.w) && obj.w > 0) instance.w = obj.w;
    if (typeof obj.h === "number" && Number.isFinite(obj.h) && obj.h > 0) instance.h = obj.h;
    return instance;
}

function migrateTopLevelMasks(
    chips: AnnotationChipInstance[],
    rawTopMasks: unknown,
    chipScale?: ChipScale,
): void {
    const topMasks = normalizeMaskList(rawTopMasks);
    if (!topMasks || chips.length === 0 || (chips[0].masks && chips[0].masks.length > 0)) return;
    const target = chips[0];
    const tx = new ChipTransform(target.x, target.y, normalizeChipScale(target.scale), target.rotation, !!target.flipX);
    const isLegacyZero = target.x === 0 && target.y === 0 && (target.rotation !== 0 || !!target.flipX);
    if (isLegacyZero) {
        const w = target.w || (chipScale && Number.isFinite(chipScale.widthMm) ? chipScale.widthMm : undefined);
        const h = target.h || (chipScale && Number.isFinite(chipScale.heightMm) ? chipScale.heightMm : undefined);
        if (w && h) {
            tx.alignLocalAABBTopLeftTo(new AABB(0, 0, w, h), 0, 0);
        }
    }
    target.masks = topMasks.map(mask => ({
        points: mask.points.map(pt => tx.worldToLocal(pt.x, pt.y)),
    }));
}

function normalizeMaskEntry(entry: unknown): AnnotationMask | null {
    if (!entry || typeof entry !== "object") return null;
    const obj = entry as JsonObject;
    if (obj.enabled === false) return null;
    if (!Array.isArray(obj.points)) return null;
    const points: AnnotationMaskPoint[] = [];
    for (const pt of obj.points) {
        if (!pt || typeof pt !== "object") continue;
        const x = Number((pt as JsonObject).x);
        const y = Number((pt as JsonObject).y);
        if (Number.isFinite(x) && Number.isFinite(y)) {
            points.push({ x, y });
        }
    }
    if (points.length < 3) return null;
    return { points };
}

function normalizeMaskList(masks: unknown): AnnotationMask[] | undefined {
    if (!Array.isArray(masks)) return undefined;
    const result: AnnotationMask[] = [];
    for (const item of masks) {
        const normalized = normalizeMaskEntry(item);
        if (normalized) result.push(normalized);
    }
    return result.length > 0 ? result : undefined;
}

function ensureAtLeastOneListedChip(chips: AnnotationChipInstance[]): void {
    if (chips.length > 0 && chips.every(chip => chip.listed === false)) {
        delete chips[0].listed;
    }
}

const upgradeV3ToV4: Upgrade = (data, { chipScale, chipName }) => {
    let chips: AnnotationChipInstance[] = [];
    if (Array.isArray(data.chips)) {
        for (const item of data.chips) {
            const normalized = normalizeChipEntry(item);
            if (!normalized) throw new Error("Invalid chip instance");
            chips.push(normalized);
        }
    } else if (typeof chipName === "string" && chipName.trim()) {
        const w = typeof data.w === "number" && Number.isFinite(data.w) && data.w > 0
            ? data.w
            : (chipScale && Number.isFinite(chipScale.widthMm) ? chipScale.widthMm : undefined);
        const h = typeof data.h === "number" && Number.isFinite(data.h) && data.h > 0
            ? data.h
            : (chipScale && Number.isFinite(chipScale.heightMm) ? chipScale.heightMm : undefined);
        const instance: AnnotationChipInstance = { chip: chipName.trim(), x: 0, y: 0, rotation: 0 };
        if (w !== undefined) instance.w = w;
        if (h !== undefined) instance.h = h;
        chips = [instance];
    }

    const single = chips.length === 1 ? chips[0] : null;
    if (single && !single.x && !single.y && (single.rotation || single.flipX)) {
        const w = single.w || chipScale?.widthMm;
        const h = single.h || chipScale?.heightMm;
        if (w && h) {
            const tx = new ChipTransform(0, 0, normalizeChipScale(single.scale), single.rotation, !!single.flipX);
            tx.alignLocalAABBTopLeftTo(new AABB(0, 0, w, h), 0, 0);
            single.x = tx.x;
            single.y = tx.y;
        }
    }
    const upgraded: JsonObject = {
        version: 4,
        chips,
        polylines: data.polylines || [],
        texts: data.texts || [],
    };
    if (data.camera && typeof data.camera === "object") {
        upgraded.camera = data.camera;
    }
    if (data.exportView && typeof data.exportView === "object") {
        upgraded.exportView = data.exportView;
    }
    migrateTopLevelMasks(chips, data.masks, chipScale);
    ensureAtLeastOneListedChip(chips);
    return upgraded;
};

const upgrades: { [version: number]: Upgrade } = {
    1: upgradeV1ToV2,
    2: upgradeV2ToV3,
    3: upgradeV3ToV4,
};

function resolveContext(scaleOrContext?: ChipScale | AnnotationUpgradeContext): AnnotationUpgradeContext {
    if (!scaleOrContext) return {};
    if ("mmPerPixel" in scaleOrContext) {
        return { chipScale: scaleOrContext };
    }
    return scaleOrContext;
}

function isFinitePositiveRect(rect: unknown): rect is { x1: number; y1: number; x2: number; y2: number } {
    if (!rect || typeof rect !== "object") return false;
    const obj = rect as JsonObject;
    return Number.isFinite(obj.x1)
        && Number.isFinite(obj.y1)
        && Number.isFinite(obj.x2)
        && Number.isFinite(obj.y2)
        && Math.abs(obj.x2 - obj.x1) > 0
        && Math.abs(obj.y2 - obj.y1) > 0;
}

export function computeLegacyScreenRefPxPerMm(
    data: JsonObject,
    context: AnnotationUpgradeContext,
): number {
    if (isFinitePositiveRect(data.camera)) {
        const w = Math.abs(data.camera.x2 - data.camera.x1);
        const h = Math.abs(data.camera.y2 - data.camera.y1);
        return Math.min(LEGACY_SCREEN_REF_WIDTH / w, LEGACY_SCREEN_REF_HEIGHT / h);
    }

    const chips = Array.isArray(data.chips) ? data.chips : [];
    if (chips.length > 0) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (let i = 0; i < chips.length; i++) {
            const chip = chips[i] as JsonObject;
            if (!chip || typeof chip !== "object") continue;
            const rawW = typeof chip.w === "number" && Number.isFinite(chip.w) && chip.w > 0
                ? chip.w
                : (chips.length === 1 && context.chipScale && Number.isFinite(context.chipScale.widthMm) ? context.chipScale.widthMm : 0);
            const rawH = typeof chip.h === "number" && Number.isFinite(chip.h) && chip.h > 0
                ? chip.h
                : (chips.length === 1 && context.chipScale && Number.isFinite(context.chipScale.heightMm) ? context.chipScale.heightMm : 0);
            if (!(rawW > 0) || !(rawH > 0)) continue;
            const scale = normalizeChipScale(chip.scale);
            const scaledW = rawW * scale;
            const scaledH = rawH * scale;
            const rot = typeof chip.rotation === "number" && Number.isFinite(chip.rotation) ? Math.abs(Math.round(chip.rotation)) : 0;
            const spanX = (rot & 1) === 1 ? scaledH : scaledW;
            const spanY = (rot & 1) === 1 ? scaledW : scaledH;
            const x = typeof chip.x === "number" && Number.isFinite(chip.x) ? chip.x : 0;
            const y = typeof chip.y === "number" && Number.isFinite(chip.y) ? chip.y : 0;
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x + spanX > maxX) maxX = x + spanX;
            if (y + spanY > maxY) maxY = y + spanY;
        }
        const unionW = maxX - minX;
        const unionH = maxY - minY;
        if (Number.isFinite(unionW) && Number.isFinite(unionH) && unionW > 0 && unionH > 0) {
            return Math.min(LEGACY_SCREEN_REF_WIDTH / unionW, LEGACY_SCREEN_REF_HEIGHT / unionH);
        }
    }

    if (context.chipScale && Number.isFinite(context.chipScale.widthMm) && Number.isFinite(context.chipScale.heightMm)
        && context.chipScale.widthMm > 0 && context.chipScale.heightMm > 0) {
        return Math.min(
            LEGACY_SCREEN_REF_WIDTH / context.chipScale.widthMm,
            LEGACY_SCREEN_REF_HEIGHT / context.chipScale.heightMm,
        );
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of (Array.isArray(data.polylines) ? data.polylines : [])) {
        for (const pt of (p && Array.isArray(p.points) ? p.points : [])) {
            if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
                if (pt.x < minX) minX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y > maxY) maxY = pt.y;
            }
        }
    }
    for (const t of (Array.isArray(data.texts) ? data.texts : [])) {
        if (t && Number.isFinite(t.x) && Number.isFinite(t.y)) {
            if (t.x < minX) minX = t.x;
            if (t.y < minY) minY = t.y;
            if (t.x > maxX) maxX = t.x;
            if (t.y > maxY) maxY = t.y;
        }
    }
    if (Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY)) {
        const w = maxX - minX;
        const h = maxY - minY;
        if (w > 0 || h > 0) {
            return Math.min(LEGACY_SCREEN_REF_WIDTH / Math.max(w, 1), LEGACY_SCREEN_REF_HEIGHT / Math.max(h, 1));
        }
    }
    return 100;
}

function isPurePhysicalSize(raw: unknown): raw is number {
    return typeof raw === "number" && Number.isFinite(raw) && raw >= 0;
}

function normalizePhysicalSize(raw: unknown, refPxPerMm: number): number {
    if (typeof raw === "number") {
        return Number.isFinite(raw) && raw >= 0 ? raw : 0;
    }
    if (raw && typeof raw === "object") {
        const obj = raw as JsonObject;
        const onCanvas = typeof obj.onCanvas === "number" && Number.isFinite(obj.onCanvas) ? obj.onCanvas : 0;
        const onScreen = typeof obj.onScreen === "number" && Number.isFinite(obj.onScreen) ? obj.onScreen : 0;
        const total = Math.max(0, onCanvas + (onScreen !== 0 ? onScreen / refPxPerMm : 0));
        return total > 0 ? roundSignificant(total, 4) : 0;
    }
    return 0;
}

function normalizeScreenLineWidth(raw: unknown, refPxPerMm: number): number {
    if (typeof raw === "number") {
        return Number.isFinite(raw) && raw >= 0 ? raw : 0;
    }
    if (raw && typeof raw === "object") {
        const obj = raw as JsonObject;
        const onCanvas = typeof obj.onCanvas === "number" && Number.isFinite(obj.onCanvas) ? obj.onCanvas : 0;
        const onScreen = typeof obj.onScreen === "number" && Number.isFinite(obj.onScreen) ? obj.onScreen : 0;
        if (onCanvas === 0) {
            return Math.max(0, onScreen);
        }
        const total = Math.max(0, onScreen + onCanvas * refPxPerMm);
        return total > 0 ? roundSignificant(total, 4) : 0;
    }
    return 0;
}

function normalizeTextEntry(text: JsonObject): JsonObject {
    const result: JsonObject = { ...text };
    const rotation = normalizeQuarterTurns(result.rotation);
    if (rotation !== 0) result.rotation = rotation;
    else delete result.rotation;
    const anchor = normalizeTextAnchor(result.anchor);
    if (anchor !== "center") result.anchor = anchor;
    else delete result.anchor;
    return result;
}

function normalizeSizesInData(data: JsonObject, context: AnnotationUpgradeContext): JsonObject {
    const polylines = Array.isArray(data.polylines) ? data.polylines : [];
    const texts = Array.isArray(data.texts) ? data.texts : [];
    const needsNormalization = polylines.some((p: JsonObject) => !p || !isPurePhysicalSize(p.lineWidth))
        || texts.some((t: JsonObject) => !t || !isPurePhysicalSize(t.fontSize));
    if (!needsNormalization) return data;

    const refPxPerMm = computeLegacyScreenRefPxPerMm(data, context);
    return {
        ...data,
        polylines: polylines.map((polyline: JsonObject) => ({
            ...polyline,
            lineWidth: normalizeScreenLineWidth(polyline ? polyline.lineWidth : 0, refPxPerMm),
        })),
        texts: texts.map((text: JsonObject) => ({
            ...text,
            fontSize: normalizePhysicalSize(text ? text.fontSize : 0, refPxPerMm),
        })),
    };
}

function assertStoredMasks(masks: unknown): void {
    if (masks === undefined) return;
    if (!Array.isArray(masks) || masks.some(mask => !mask || mask.enabled === false
        || !Array.isArray(mask.points) || mask.points.length < 3
        || mask.points.some((pt: AnnotationMaskPoint) => !pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)))) {
        throw new Error("Invalid stored mask");
    }
}

// Import and clipboard normalization may discard malformed entries. Never do that to a saved document.
export function upgradeStoredAnnotation(annotation: Annotation, context: AnnotationUpgradeContext): AnnotationData {
    const data = annotation.content as JsonObject;
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Missing annotation content");
    const version = annotation.version ?? data.version ?? 1;
    if (data.version !== undefined && data.version !== version) throw new Error("Annotation version mismatch");
    assertStoredMasks(data.masks);
    if (Array.isArray(data.chips)) {
        for (const entry of data.chips) {
            if (!entry) throw new Error("Invalid stored chip");
            assertStoredMasks(entry.masks);
        }
        if (data.chips.every((entry: JsonObject) => entry.listed === false)) throw new Error("No listed chip");
    }
    return upgradeAnnotationData({ ...data, version }, context);
}

export function upgradeAnnotationData(
    input: unknown,
    scaleOrContext?: ChipScale | AnnotationUpgradeContext,
): AnnotationData {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Invalid annotation JSON");
    }

    const context = resolveContext(scaleOrContext);
    let data = input as JsonObject;
    let version = typeof data.version === "number" ? data.version : 1;
    if (!Number.isInteger(version) || version < 1) {
        throw new Error(`Invalid annotation JSON version: ${version}`);
    }
    if (version > ANNOTATION_DATA_VERSION) {
        throw new Error(`Unsupported annotation JSON version: ${version}`);
    }

    while (version < ANNOTATION_DATA_VERSION) {
        const upgrade = upgrades[version];
        if (!upgrade) throw new Error(`Missing annotation JSON upgrade: ${version}`);
        data = upgrade(data, context);
        version = data.version;
    }

    if (data.chips !== undefined && !Array.isArray(data.chips)) {
        throw new Error("Invalid chip instances");
    }
    if (Array.isArray(data.chips) || data.masks !== undefined) {
        const copy = { ...data };
        if (Array.isArray(copy.chips)) {
            const normalizedChips: AnnotationChipInstance[] = [];
            for (const item of copy.chips) {
                const normalized = normalizeChipEntry(item);
                if (normalized) normalizedChips.push(normalized);
            }
            if (normalizedChips.length !== copy.chips.length) throw new Error("Invalid chip instance");
            copy.chips = normalizedChips;
            if (copy.masks !== undefined) {
                migrateTopLevelMasks(normalizedChips, copy.masks, context.chipScale);
            }
            ensureAtLeastOneListedChip(normalizedChips);
        }
        delete copy.masks;
        data = copy;
    }

    const polylines = data.polylines ?? [];
    const texts = data.texts ?? [];
    if (!Array.isArray(polylines) || !Array.isArray(texts)
        || polylines.some(p => !p || !Array.isArray(p.points)
            || p.points.some((pt: JsonObject) => !pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)))
        || texts.some(t => !t || typeof t.text !== "string" || !Number.isFinite(t.x) || !Number.isFinite(t.y))) {
        throw new Error("Invalid annotation geometry");
    }
    const normalizedSizes = normalizeSizesInData({ ...data, polylines, texts }, context);
    const rawTexts = Array.isArray(normalizedSizes.texts) ? normalizedSizes.texts : [];
    return {
        ...normalizedSizes,
        texts: rawTexts.map((text: JsonObject) => normalizeTextEntry(text)),
    } as AnnotationData;
}
