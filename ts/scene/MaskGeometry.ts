import { AABB } from "../util/AABB";
import { ChipTransform } from "./ChipTransform";

export interface MaskPoint {
    readonly x: number;
    readonly y: number;
}

export interface MaskPolygon {
    readonly points: readonly MaskPoint[];
}

export interface PreparedMaskPolygon {
    readonly points: readonly MaskPoint[];
    readonly aabb: AABB;
}

export interface VisibleTileRange {
    readonly iMin: number;
    readonly iMax: number;
    readonly jMin: number;
    readonly jMax: number;
}

const AREA_EPS = 1e-12;
const GEOM_EPS = 1e-9;

/**
 * Shoelace signed area. In Y-down canvas/screen coordinates, clockwise winding yields positive area.
 */
export function signedPolygonArea(points: readonly MaskPoint[]): number {
    if (!points || points.length < 3) return 0;
    let sum = 0;
    const len = points.length;
    for (let i = 0, j = len - 1; i < len; j = i++) {
        sum += points[j].x * points[i].y - points[i].x * points[j].y;
    }
    return sum * 0.5;
}

/**
 * Normalizes polygon vertices to clockwise winding in Y-down coordinates so nonzero fill/clip computes union.
 */
export function ensureClockwisePolygon(points: readonly MaskPoint[]): MaskPoint[] {
    if (!points || points.length < 3) return [];
    const copy = points.map(pt => ({ x: pt.x, y: pt.y }));
    if (signedPolygonArea(copy) < 0) {
        copy.reverse();
    }
    return copy;
}

export function polygonAABB(points: readonly MaskPoint[]): AABB | null {
    if (!points || points.length === 0) return null;
    let x1 = Infinity;
    let y1 = Infinity;
    let x2 = -Infinity;
    let y2 = -Infinity;
    for (const pt of points) {
        if (pt.x < x1) x1 = pt.x;
        if (pt.y < y1) y1 = pt.y;
        if (pt.x > x2) x2 = pt.x;
        if (pt.y > y2) y2 = pt.y;
    }
    return new AABB(x1, y1, x2, y2);
}

export function prepareMaskPolygons(polygons: readonly MaskPolygon[]): PreparedMaskPolygon[] {
    if (!polygons || polygons.length === 0) return [];
    const prepared: PreparedMaskPolygon[] = [];
    for (const poly of polygons) {
        if (!poly || !poly.points || poly.points.length < 3) continue;
        if (Math.abs(signedPolygonArea(poly.points)) <= AREA_EPS) continue;
        const points = ensureClockwisePolygon(poly.points);
        const aabb = polygonAABB(points);
        if (aabb) {
            prepared.push({ points, aabb });
        }
    }
    return prepared;
}

export function transformMaskPolygonsToLocal(
    worldPolygons: readonly MaskPolygon[],
    transform: ChipTransform,
): PreparedMaskPolygon[] {
    if (!worldPolygons || worldPolygons.length === 0) return [];
    const localPolys: MaskPolygon[] = worldPolygons.map(poly => ({
        points: (poly.points || []).map(pt => transform.worldToLocal(pt.x, pt.y)),
    }));
    return prepareMaskPolygons(localPolys);
}

function clipAgainstEdge(
    points: readonly MaskPoint[],
    isInside: (p: MaskPoint) => boolean,
    intersect: (a: MaskPoint, b: MaskPoint) => MaskPoint,
): MaskPoint[] {
    if (points.length === 0) return [];
    const output: MaskPoint[] = [];
    let prev = points[points.length - 1];
    let prevInside = isInside(prev);
    for (let i = 0; i < points.length; i++) {
        const cur = points[i];
        const curInside = isInside(cur);
        if (curInside) {
            if (!prevInside) {
                output.push(intersect(prev, cur));
            }
            output.push({ x: cur.x, y: cur.y });
        } else if (prevInside) {
            output.push(intersect(prev, cur));
        }
        prev = cur;
        prevInside = curInside;
    }
    return output;
}

/**
 * Sutherland-Hodgman polygon clip against an axis-aligned bounding box.
 */
export function clipPolygonToAABB(points: readonly MaskPoint[], box: AABB): MaskPoint[] {
    if (!points || points.length < 3 || !box) return [];
    const minX = Math.min(box.x1, box.x2);
    const minY = Math.min(box.y1, box.y2);
    const maxX = Math.max(box.x1, box.x2);
    const maxY = Math.max(box.y1, box.y2);

    let result: MaskPoint[] = points.map(p => ({ x: p.x, y: p.y }));
    result = clipAgainstEdge(
        result,
        p => p.x >= minX,
        (a, b) => {
            const dx = b.x - a.x;
            const t = Math.abs(dx) < GEOM_EPS ? 0 : (minX - a.x) / dx;
            return { x: minX, y: a.y + t * (b.y - a.y) };
        },
    );
    result = clipAgainstEdge(
        result,
        p => p.x <= maxX,
        (a, b) => {
            const dx = b.x - a.x;
            const t = Math.abs(dx) < GEOM_EPS ? 0 : (maxX - a.x) / dx;
            return { x: maxX, y: a.y + t * (b.y - a.y) };
        },
    );
    result = clipAgainstEdge(
        result,
        p => p.y >= minY,
        (a, b) => {
            const dy = b.y - a.y;
            const t = Math.abs(dy) < GEOM_EPS ? 0 : (minY - a.y) / dy;
            return { x: a.x + t * (b.x - a.x), y: minY };
        },
    );
    result = clipAgainstEdge(
        result,
        p => p.y <= maxY,
        (a, b) => {
            const dy = b.y - a.y;
            const t = Math.abs(dy) < GEOM_EPS ? 0 : (maxY - a.y) / dy;
            return { x: a.x + t * (b.x - a.x), y: maxY };
        },
    );
    return result;
}

export function aabbsOverlap(a: AABB, b: AABB): boolean {
    if (!a || !b) return false;
    return !(a.x2 < b.x1 || a.x1 > b.x2 || a.y2 < b.y1 || a.y1 > b.y2);
}

export function computeEffectiveMaskBounds(
    clipBounds: AABB,
    polygons: readonly PreparedMaskPolygon[],
): AABB | null {
    if (!clipBounds || !polygons || polygons.length === 0) return null;
    const boxes: AABB[] = [];
    for (const poly of polygons) {
        if (!aabbsOverlap(poly.aabb, clipBounds)) continue;
        const clipped = clipPolygonToAABB(poly.points, clipBounds);
        if (clipped.length < 3 || Math.abs(signedPolygonArea(clipped)) <= AREA_EPS) continue;
        const box = polygonAABB(clipped);
        if (box) boxes.push(box);
    }
    return boxes.length > 0 ? AABB.combineAll(boxes) : null;
}

export function pointInPolygon(x: number, y: number, points: readonly MaskPoint[]): boolean {
    if (!points || points.length < 3) return false;
    let inside = false;
    const len = points.length;
    for (let i = 0, j = len - 1; i < len; j = i++) {
        const xi = points[i].x;
        const yi = points[i].y;
        const xj = points[j].x;
        const yj = points[j].y;
        if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) {
            inside = !inside;
        }
    }
    return inside;
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
    return px >= Math.min(ax, bx) - GEOM_EPS
        && px <= Math.max(ax, bx) + GEOM_EPS
        && py >= Math.min(ay, by) - GEOM_EPS
        && py <= Math.max(ay, by) + GEOM_EPS;
}

export function segmentsIntersect(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx: number,
    cy: number,
    dx: number,
    dy: number,
): boolean {
    if (Math.max(ax, bx) < Math.min(cx, dx) - GEOM_EPS
        || Math.min(ax, bx) > Math.max(cx, dx) + GEOM_EPS
        || Math.max(ay, by) < Math.min(cy, dy) - GEOM_EPS
        || Math.min(ay, by) > Math.max(cy, dy) + GEOM_EPS) {
        return false;
    }
    const o1 = orient(ax, ay, bx, by, cx, cy);
    const o2 = orient(ax, ay, bx, by, dx, dy);
    const o3 = orient(cx, cy, dx, dy, ax, ay);
    const o4 = orient(cx, cy, dx, dy, bx, by);

    if (((o1 > GEOM_EPS && o2 < -GEOM_EPS) || (o1 < -GEOM_EPS && o2 > GEOM_EPS))
        && ((o3 > GEOM_EPS && o4 < -GEOM_EPS) || (o3 < -GEOM_EPS && o4 > GEOM_EPS))) {
        return true;
    }
    if (Math.abs(o1) <= GEOM_EPS && onSegment(ax, ay, bx, by, cx, cy)) return true;
    if (Math.abs(o2) <= GEOM_EPS && onSegment(ax, ay, bx, by, dx, dy)) return true;
    if (Math.abs(o3) <= GEOM_EPS && onSegment(cx, cy, dx, dy, ax, ay)) return true;
    if (Math.abs(o4) <= GEOM_EPS && onSegment(cx, cy, dx, dy, bx, by)) return true;
    return false;
}

export function rectIntersectsPolygon(rect: AABB, poly: PreparedMaskPolygon): boolean {
    if (!rect || !poly || poly.points.length < 3) return false;
    const rx1 = Math.min(rect.x1, rect.x2);
    const ry1 = Math.min(rect.y1, rect.y2);
    const rx2 = Math.max(rect.x1, rect.x2);
    const ry2 = Math.max(rect.y1, rect.y2);
    const pa = poly.aabb;
    if (rx2 < pa.x1 || rx1 > pa.x2 || ry2 < pa.y1 || ry1 > pa.y2) return false;

    const pts = poly.points;
    for (const pt of pts) {
        if (pt.x >= rx1 - GEOM_EPS && pt.x <= rx2 + GEOM_EPS && pt.y >= ry1 - GEOM_EPS && pt.y <= ry2 + GEOM_EPS) {
            return true;
        }
    }

    if (pointInPolygon(rx1, ry1, pts)
        || pointInPolygon(rx2, ry1, pts)
        || pointInPolygon(rx2, ry2, pts)
        || pointInPolygon(rx1, ry2, pts)) {
        return true;
    }

    const len = pts.length;
    for (let i = 0, j = len - 1; i < len; j = i++) {
        const ax = pts[j].x;
        const ay = pts[j].y;
        const bx = pts[i].x;
        const by = pts[i].y;
        if (segmentsIntersect(ax, ay, bx, by, rx1, ry1, rx2, ry1)
            || segmentsIntersect(ax, ay, bx, by, rx2, ry1, rx2, ry2)
            || segmentsIntersect(ax, ay, bx, by, rx2, ry2, rx1, ry2)
            || segmentsIntersect(ax, ay, bx, by, rx1, ry2, rx1, ry1)) {
            return true;
        }
    }
    return false;
}

export function rectIntersectsAnyPolygon(rect: AABB, polygons: readonly PreparedMaskPolygon[]): boolean {
    if (!rect || !polygons || polygons.length === 0) return false;
    for (const poly of polygons) {
        if (rectIntersectsPolygon(rect, poly)) return true;
    }
    return false;
}

export function computeVisibleTileRange(
    effectiveLocalBounds: AABB,
    tileMmSize: number,
    xCount: number,
    yCount: number,
): VisibleTileRange | null {
    if (!effectiveLocalBounds || !(tileMmSize > 0) || xCount <= 0 || yCount <= 0) return null;
    const minX = Math.min(effectiveLocalBounds.x1, effectiveLocalBounds.x2);
    const minY = Math.min(effectiveLocalBounds.y1, effectiveLocalBounds.y2);
    const maxX = Math.max(effectiveLocalBounds.x1, effectiveLocalBounds.x2);
    const maxY = Math.max(effectiveLocalBounds.y1, effectiveLocalBounds.y2);
    if (maxX <= 0 || maxY <= 0) return null;

    const iMin = Math.max(0, Math.floor(minX / tileMmSize));
    const iMax = Math.min(xCount - 1, Math.floor(Math.max(minX, maxX - GEOM_EPS) / tileMmSize));
    const jMin = Math.max(0, Math.floor(minY / tileMmSize));
    const jMax = Math.min(yCount - 1, Math.floor(Math.max(minY, maxY - GEOM_EPS) / tileMmSize));
    if (iMin > iMax || jMin > jMax) return null;
    return { iMin, iMax, jMin, jMax };
}
