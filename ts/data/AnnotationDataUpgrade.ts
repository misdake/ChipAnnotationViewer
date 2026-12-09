import type { AnnotationChipInstance, AnnotationData, AnnotationMask, AnnotationMaskPoint } from "./Annotation";
import { ANNOTATION_DATA_VERSION } from "./AnnotationVersion";
import type { ChipScale } from "../scene/ChipScale";
import { ChipTransform, QuarterTurn } from "../scene/ChipTransform";
import { AABB } from "../util/AABB";
import { roundSignificant } from "../util/PhysicalUnit";

type JsonObject = { [key: string]: any };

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
                onCanvas: polyline.lineWidth ? roundSignificant((polyline.lineWidth.onCanvas || 0) * scale, 4) : 0,
            },
        })),
        texts: (data.texts || []).map((text: JsonObject) => ({
            ...text,
            x: (text.x || 0) * scale,
            y: (text.y || 0) * scale,
            fontSize: {
                onScreen: text.fontSize ? text.fontSize.onScreen || 0 : 0,
                onCanvas: text.fontSize ? roundSignificant((text.fontSize.onCanvas || 0) * scale, 4) : 0,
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
    const tx = new ChipTransform(target.x, target.y, 1, target.rotation, !!target.flipX);
    const isLegacyZero = target.x === 0 && target.y === 0 && (target.rotation !== 0 || !!target.flipX);
    if (isLegacyZero) {
        const w = target.w || (chipScale && Number.isFinite(chipScale.widthMm) ? chipScale.widthMm : undefined);
        const h = target.h || (chipScale && Number.isFinite(chipScale.heightMm) ? chipScale.heightMm : undefined);
        if (w && h) {
            tx.alignLocalAABBTopLeftTo(new AABB(0, 0, w, h), 0, 0);
        }
    }
    target.masks = topMasks.map(mask => {
        const entry: AnnotationMask = {
            points: mask.points.map(pt => tx.worldToLocal(pt.x, pt.y)),
        };
        if (mask.enabled === false) entry.enabled = false;
        return entry;
    });
}

function normalizeMaskEntry(entry: unknown): AnnotationMask | null {
    if (!entry || typeof entry !== "object") return null;
    const obj = entry as JsonObject;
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
    const mask: AnnotationMask = { points };
    if (obj.enabled === false) {
        mask.enabled = false;
    }
    return mask;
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
            if (normalized) chips.push(normalized);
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

    const upgraded: JsonObject = {
        version: 4,
        chips,
        polylines: data.polylines || [],
        texts: data.texts || [],
    };
    if (data.camera && typeof data.camera === "object") {
        upgraded.camera = data.camera;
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

    if (Array.isArray(data.chips) || data.masks !== undefined) {
        const copy = { ...data };
        if (Array.isArray(copy.chips)) {
            const normalizedChips: AnnotationChipInstance[] = [];
            for (const item of copy.chips) {
                const normalized = normalizeChipEntry(item);
                if (normalized) normalizedChips.push(normalized);
            }
            copy.chips = normalizedChips;
            if (copy.masks !== undefined) {
                migrateTopLevelMasks(normalizedChips, copy.masks, context.chipScale);
            }
            ensureAtLeastOneListedChip(normalizedChips);
        }
        delete copy.masks;
        data = copy;
    }

    return data as AnnotationData;
}
