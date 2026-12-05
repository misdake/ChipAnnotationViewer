import type { AnnotationData } from "./Annotation";
import { ANNOTATION_DATA_VERSION } from "./AnnotationVersion";
import type { ChipScale } from "../scene/ChipScale";

type JsonObject = { [key: string]: any };
type Upgrade = (data: JsonObject, chipScale?: ChipScale) => JsonObject;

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
    return (((color.r & 0xff) << 24) | ((color.g & 0xff) << 16) | ((color.b & 0xff) << 8) | Math.round(alpha * 255)) >>> 0;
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

const upgradeV2ToV3: Upgrade = (data, chipScale) => {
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

const upgrades: { [version: number]: Upgrade } = {
    1: upgradeV1ToV2,
    2: upgradeV2ToV3,
};

export function upgradeAnnotationData(input: unknown, chipScale?: ChipScale): AnnotationData {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new Error("Invalid annotation JSON");
    }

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
        data = upgrade(data, chipScale);
        version = data.version;
    }

    return data as AnnotationData;
}
