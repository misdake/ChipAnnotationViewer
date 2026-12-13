import { normalizeQuarterTurns, QuarterTurn } from "../scene/ChipTransform";

export type TextAnchor =
    | "top-left"
    | "top"
    | "top-right"
    | "left"
    | "center"
    | "right"
    | "bottom-left"
    | "bottom"
    | "bottom-right";

export type TextAlign = "left" | "center" | "right";

export interface TextAnchorDef {
    readonly value: TextAnchor;
    readonly label: string;
    readonly ax: number;
    readonly ay: number;
    readonly align: TextAlign;
    readonly baseline: CanvasTextBaseline;
}

export const TEXT_ANCHORS: ReadonlyArray<TextAnchorDef> = [
    { value: "top-left", label: "Top Left", ax: 0, ay: 0, align: "left", baseline: "top" },
    { value: "top", label: "Top Center", ax: 0.5, ay: 0, align: "center", baseline: "top" },
    { value: "top-right", label: "Top Right", ax: 1, ay: 0, align: "right", baseline: "top" },
    { value: "left", label: "Middle Left", ax: 0, ay: 0.5, align: "left", baseline: "middle" },
    { value: "center", label: "Center", ax: 0.5, ay: 0.5, align: "center", baseline: "middle" },
    { value: "right", label: "Middle Right", ax: 1, ay: 0.5, align: "right", baseline: "middle" },
    { value: "bottom-left", label: "Bottom Left", ax: 0, ay: 1, align: "left", baseline: "bottom" },
    { value: "bottom", label: "Bottom Center", ax: 0.5, ay: 1, align: "center", baseline: "bottom" },
    { value: "bottom-right", label: "Bottom Right", ax: 1, ay: 1, align: "right", baseline: "bottom" },
];

export function normalizeTextAnchor(raw: unknown): TextAnchor {
    if (typeof raw === "string") {
        for (let i = 0; i < TEXT_ANCHORS.length; i++) {
            if (TEXT_ANCHORS[i].value === raw) return TEXT_ANCHORS[i].value;
        }
    }
    return "center";
}

export function getTextAnchorMetrics(anchor: TextAnchor): {
    ax: number;
    ay: number;
    align: TextAlign;
    baseline: CanvasTextBaseline;
} {
    for (let i = 0; i < TEXT_ANCHORS.length; i++) {
        const entry = TEXT_ANCHORS[i];
        if (entry.value === anchor) {
            return {
                ax: entry.ax,
                ay: entry.ay,
                align: entry.align,
                baseline: entry.baseline,
            };
        }
    }
    return { ax: 0.5, ay: 0.5, align: "center", baseline: "middle" };
}

export function rotateLocalPointCW(lx: number, ly: number, rotation: QuarterTurn): { x: number; y: number } {
    const rot = normalizeQuarterTurns(rotation);
    if (rot === 1) return { x: -ly, y: lx };
    if (rot === 2) return { x: -lx, y: -ly };
    if (rot === 3) return { x: ly, y: -lx };
    return { x: lx, y: ly };
}

export function computeTextWorldBounds(
    x: number,
    y: number,
    width: number,
    height: number,
    anchor: TextAnchor,
    rotation: QuarterTurn,
): { x1: number; y1: number; x2: number; y2: number } {
    const { ax, ay } = getTextAnchorMetrics(anchor);
    const lx1 = -ax * width;
    const lx2 = (1 - ax) * width;
    const ly1 = -ay * height;
    const ly2 = (1 - ay) * height;
    const rot = normalizeQuarterTurns(rotation);
    if (rot === 1) {
        return { x1: x - ly2, y1: y + lx1, x2: x - ly1, y2: y + lx2 };
    }
    if (rot === 2) {
        return { x1: x - lx2, y1: y - ly2, x2: x - lx1, y2: y - ly1 };
    }
    if (rot === 3) {
        return { x1: x + ly1, y1: y - lx2, x2: x + ly2, y2: y - lx1 };
    }
    return { x1: x + lx1, y1: y + ly1, x2: x + lx2, y2: y + ly2 };
}

export function computeTextUnderlineWorldSegment(
    x: number,
    y: number,
    width: number,
    height: number,
    anchor: TextAnchor,
    rotation: QuarterTurn,
): { x1: number; y1: number; x2: number; y2: number } {
    const { ax, ay } = getTextAnchorMetrics(anchor);
    const lx1 = -ax * width;
    const lx2 = (1 - ax) * width;
    const ly = (1 - ay) * height;
    const p1 = rotateLocalPointCW(lx1, ly, rotation);
    const p2 = rotateLocalPointCW(lx2, ly, rotation);
    return {
        x1: x + p1.x,
        y1: y + p1.y,
        x2: x + p2.x,
        y2: y + p2.y,
    };
}

export function computeAnchorShiftWorldDelta(
    width: number,
    height: number,
    fromAnchor: TextAnchor,
    toAnchor: TextAnchor,
    rotation: QuarterTurn,
): { dx: number; dy: number } {
    const from = getTextAnchorMetrics(fromAnchor);
    const to = getTextAnchorMetrics(toAnchor);
    const pt = rotateLocalPointCW((to.ax - from.ax) * width, (to.ay - from.ay) * height, rotation);
    return { dx: pt.x, dy: pt.y };
}

export function flipTextAnchorWorld(
    anchor: TextAnchor,
    rotation: QuarterTurn,
    axis: "x" | "y",
): TextAnchor {
    const { ax, ay } = getTextAnchorMetrics(anchor);
    const rotOdd = (normalizeQuarterTurns(rotation) & 1) === 1;
    const flipLocalX = (axis === "x" && !rotOdd) || (axis === "y" && rotOdd);
    const nextAx = flipLocalX ? 1 - ax : ax;
    const nextAy = flipLocalX ? ay : 1 - ay;
    for (let i = 0; i < TEXT_ANCHORS.length; i++) {
        const entry = TEXT_ANCHORS[i];
        if (entry.ax === nextAx && entry.ay === nextAy) {
            return entry.value;
        }
    }
    return "center";
}
