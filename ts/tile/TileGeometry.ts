import { QuarterTurn } from '../scene/ChipTransform';
import { Projection2D } from '../scene/Projection2D';
import { ScreenRect } from '../util/ScreenRect';

/**
 * Computes integer-snapped screen vertex coordinates along a tile grid axis.
 */
export function computeTileVertices(
    projection: Projection2D,
    count: number,
    targetSize: number,
    horizontal: boolean,
    out: number[],
): void {
    const rotation = projection.getRotation();
    const useYAxis = horizontal ? (rotation & 1) === 1 : (rotation & 1) === 0;
    out.length = count + 1;
    for (let i = 0; i <= count; i++) {
        const point = horizontal
            ? projection.toScreen(i * targetSize, 0)
            : projection.toScreen(0, i * targetSize);
        out[i] = Math.round(useYAxis ? point.y : point.x);
    }
}

/**
 * Resolves a snapped tile screen rectangle from grid vertices under a 90-degree rotation and optional mirror.
 */
export function computeTileScreenRect(
    uVertices: readonly number[],
    vVertices: readonly number[],
    i: number,
    j: number,
    rotation: QuarterTurn,
): ScreenRect {
    let left: number;
    let right: number;
    let top: number;
    let bottom: number;
    if ((rotation & 1) === 1) {
        const vx0 = vVertices[j];
        const vx1 = vVertices[j + 1];
        const uy0 = uVertices[i];
        const uy1 = uVertices[i + 1];
        left = Math.min(vx0, vx1);
        right = Math.max(vx0, vx1);
        top = Math.min(uy0, uy1);
        bottom = Math.max(uy0, uy1);
    } else {
        const ux0 = uVertices[i];
        const ux1 = uVertices[i + 1];
        const vy0 = vVertices[j];
        const vy1 = vVertices[j + 1];
        left = Math.min(ux0, ux1);
        right = Math.max(ux0, ux1);
        top = Math.min(vy0, vy1);
        bottom = Math.max(vy0, vy1);
    }
    return new ScreenRect(left, top, right - left, bottom - top);
}

export function isTileRectVisible(
    rect: ScreenRect,
    screenWidth: number,
    screenHeight: number,
    margin: number,
): boolean {
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (rect.left - margin >= screenWidth || rect.top - margin >= screenHeight) return false;
    if (rect.left + rect.width + margin <= 0 || rect.top + rect.height + margin <= 0) return false;
    return true;
}

/**
 * Computes the snapped axis-aligned screen rectangle of a chip's true image bounds.
 */
export function computeChipScreenRect(
    projection: Projection2D,
    chipWidth: number,
    chipHeight: number,
): ScreenRect {
    const p1 = projection.toScreen(0, 0);
    const p2 = projection.toScreen(chipWidth, chipHeight);
    const left = Math.round(Math.min(p1.x, p2.x));
    const right = Math.round(Math.max(p1.x, p2.x));
    const top = Math.round(Math.min(p1.y, p2.y));
    const bottom = Math.round(Math.max(p1.y, p2.y));
    return new ScreenRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
}
