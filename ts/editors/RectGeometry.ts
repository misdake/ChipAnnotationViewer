import { AABB } from "../util/AABB";

export interface WorldRect {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
}

export type RectHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "move";

export interface RectResizeOptions {
    keepAspect?: boolean;
    minSize?: number;
}

export function normalizeWorldRect(rect: WorldRect): WorldRect {
    return {
        x1: Math.min(rect.x1, rect.x2),
        y1: Math.min(rect.y1, rect.y2),
        x2: Math.max(rect.x1, rect.x2),
        y2: Math.max(rect.y1, rect.y2),
    };
}

export function isValidWorldRect(rect: WorldRect | null | undefined, minSize: number = 1e-6): boolean {
    if (!rect || typeof rect !== "object") return false;
    const values = [rect.x1, rect.y1, rect.x2, rect.y2];
    if (!values.every(v => typeof v === "number" && Number.isFinite(v))) return false;
    return Math.abs(rect.x2 - rect.x1) >= minSize && Math.abs(rect.y2 - rect.y1) >= minSize;
}

export function cloneWorldRect(rect: WorldRect | null | undefined): WorldRect | null {
    if (!rect) return null;
    return { x1: rect.x1, y1: rect.y1, x2: rect.x2, y2: rect.y2 };
}

export function worldRectsEqual(
    a: WorldRect | null | undefined,
    b: WorldRect | null | undefined,
    eps: number = 1e-9,
): boolean {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return Math.abs(a.x1 - b.x1) <= eps
        && Math.abs(a.y1 - b.y1) <= eps
        && Math.abs(a.x2 - b.x2) <= eps
        && Math.abs(a.y2 - b.y2) <= eps;
}

export function worldRectToAABB(rect: WorldRect): AABB {
    const n = normalizeWorldRect(rect);
    return new AABB(n.x1, n.y1, n.x2, n.y2);
}

export function aabbToWorldRect(aabb: AABB): WorldRect {
    return {
        x1: Math.min(aabb.x1, aabb.x2),
        y1: Math.min(aabb.y1, aabb.y2),
        x2: Math.max(aabb.x1, aabb.x2),
        y2: Math.max(aabb.y1, aabb.y2),
    };
}

export function hitTestRectBorder(rect: WorldRect, wx: number, wy: number, borderRadius: number): boolean {
    if (!isValidWorldRect(rect, 0)) return false;
    const n = normalizeWorldRect(rect);
    const r = Math.max(0, borderRadius);
    const inOuter = wx >= n.x1 - r && wx <= n.x2 + r && wy >= n.y1 - r && wy <= n.y2 + r;
    if (!inOuter) return false;
    const inInner = wx > n.x1 + r && wx < n.x2 - r && wy > n.y1 + r && wy < n.y2 - r;
    return !inInner;
}

function hitSquareHandle(wx: number, wy: number, hx: number, hy: number, radius: number): boolean {
    return Math.abs(wx - hx) <= radius && Math.abs(wy - hy) <= radius;
}

export function hitTestRectHandle(
    rect: WorldRect,
    wx: number,
    wy: number,
    handleRadius: number,
    borderRadius: number = handleRadius,
    allowInteriorMove: boolean = true,
    borderMode: "move" | "resize" = "move",
): RectHandle | null {
    if (!isValidWorldRect(rect, 0)) return null;
    const n = normalizeWorldRect(rect);
    const hr = Math.max(0, handleRadius);
    const br = Math.max(0, borderRadius);
    const cx = (n.x1 + n.x2) / 2;
    const cy = (n.y1 + n.y2) / 2;

    if (hitSquareHandle(wx, wy, n.x1, n.y1, hr)) return "nw";
    if (hitSquareHandle(wx, wy, n.x2, n.y1, hr)) return "ne";
    if (hitSquareHandle(wx, wy, n.x2, n.y2, hr)) return "se";
    if (hitSquareHandle(wx, wy, n.x1, n.y2, hr)) return "sw";

    if (hitSquareHandle(wx, wy, cx, n.y1, hr)) return "n";
    if (hitSquareHandle(wx, wy, n.x2, cy, hr)) return "e";
    if (hitSquareHandle(wx, wy, cx, n.y2, hr)) return "s";
    if (hitSquareHandle(wx, wy, n.x1, cy, hr)) return "w";

    if (borderMode === "resize") {
        if (wx >= n.x1 - br && wx <= n.x2 + br && Math.abs(wy - n.y1) <= br) return "n";
        if (wy >= n.y1 - br && wy <= n.y2 + br && Math.abs(wx - n.x2) <= br) return "e";
        if (wx >= n.x1 - br && wx <= n.x2 + br && Math.abs(wy - n.y2) <= br) return "s";
        if (wy >= n.y1 - br && wy <= n.y2 + br && Math.abs(wx - n.x1) <= br) return "w";
    } else if (hitTestRectBorder(n, wx, wy, br)) {
        return "move";
    }

    if (allowInteriorMove && wx >= n.x1 && wx <= n.x2 && wy >= n.y1 && wy <= n.y2) {
        return "move";
    }
    return null;
}

export function applyRectResize(
    startRect: WorldRect,
    handle: RectHandle,
    startX: number,
    startY: number,
    curX: number,
    curY: number,
    options: RectResizeOptions = {},
): WorldRect {
    const base = normalizeWorldRect(startRect);
    const dx = curX - startX;
    const dy = curY - startY;
    const minSize = typeof options.minSize === "number" && Number.isFinite(options.minSize)
        ? Math.max(0, options.minSize)
        : 1e-6;

    if (handle === "move") {
        return {
            x1: base.x1 + dx,
            y1: base.y1 + dy,
            x2: base.x2 + dx,
            y2: base.y2 + dy,
        };
    }

    let x1 = base.x1;
    let y1 = base.y1;
    let x2 = base.x2;
    let y2 = base.y2;

    const hasW = handle === "nw" || handle === "w" || handle === "sw";
    const hasE = handle === "ne" || handle === "e" || handle === "se";
    const hasN = handle === "nw" || handle === "n" || handle === "ne";
    const hasS = handle === "sw" || handle === "s" || handle === "se";

    const isCorner = (hasW || hasE) && (hasN || hasS);
    if (options.keepAspect && isCorner) {
        const ax = hasW ? base.x2 : base.x1;
        const ay = hasN ? base.y2 : base.y1;
        const rawMx = (hasW ? base.x1 : base.x2) + dx;
        const rawMy = (hasN ? base.y1 : base.y2) + dy;
        const origW = base.x2 - base.x1;
        const origH = base.y2 - base.y1;
        const aspect = origW > 0 && origH > 0 ? origW / origH : 1;

        const vx = rawMx - ax;
        const vy = rawMy - ay;
        const signX = vx === 0 ? (hasW ? -1 : 1) : Math.sign(vx);
        const signY = vy === 0 ? (hasN ? -1 : 1) : Math.sign(vy);
        let absW = Math.max(Math.abs(vx), Math.abs(vy) * aspect);
        let absH = absW / aspect;

        if (minSize > 0 && (absW < minSize || absH < minSize)) {
            if (aspect >= 1) {
                absH = minSize;
                absW = minSize * aspect;
            } else {
                absW = minSize;
                absH = minSize / aspect;
            }
        }
        return normalizeWorldRect({
            x1: ax,
            y1: ay,
            x2: ax + signX * absW,
            y2: ay + signY * absH,
        });
    }

    if (hasW) x1 += dx;
    if (hasE) x2 += dx;
    if (hasN) y1 += dy;
    if (hasS) y2 += dy;

    if (minSize > 0) {
        if (hasW && !hasE && Math.abs(x1 - x2) < minSize) {
            x1 = x1 <= x2 ? x2 - minSize : x2 + minSize;
        } else if (hasE && !hasW && Math.abs(x2 - x1) < minSize) {
            x2 = x2 >= x1 ? x1 + minSize : x1 - minSize;
        }
        if (hasN && !hasS && Math.abs(y1 - y2) < minSize) {
            y1 = y1 <= y2 ? y2 - minSize : y2 + minSize;
        } else if (hasS && !hasN && Math.abs(y2 - y1) < minSize) {
            y2 = y2 >= y1 ? y1 + minSize : y1 - minSize;
        }
    }

    return normalizeWorldRect({ x1, y1, x2, y2 });
}

export function cursorForRectHandle(handle: RectHandle | null): string {
    switch (handle) {
        case "nw":
        case "se":
            return "nwse-resize";
        case "ne":
        case "sw":
            return "nesw-resize";
        case "n":
        case "s":
            return "ns-resize";
        case "e":
        case "w":
            return "ew-resize";
        case "move":
            return "move";
        default:
            return "";
    }
}
