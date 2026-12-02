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
 * Resolves a snapped tile screen rectangle from grid vertices under a 90-degree rotation.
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
    switch (rotation) {
        case 1:
            left = vVertices[j + 1];
            right = vVertices[j];
            top = uVertices[i];
            bottom = uVertices[i + 1];
            break;
        case 2:
            left = uVertices[i + 1];
            right = uVertices[i];
            top = vVertices[j + 1];
            bottom = vVertices[j];
            break;
        case 3:
            left = vVertices[j];
            right = vVertices[j + 1];
            top = uVertices[i + 1];
            bottom = uVertices[i];
            break;
        default:
            left = uVertices[i];
            right = uVertices[i + 1];
            top = vVertices[j];
            bottom = vVertices[j + 1];
            break;
    }
    return new ScreenRect(left, top, right - left, bottom - top);
}

export function isTileRectVisible(
    rect: ScreenRect,
    screenWidth: number,
    screenHeight: number,
    margin: number,
): boolean {
    if (rect.left - margin > screenWidth || rect.top - margin > screenHeight) return false;
    if (rect.left + rect.width + margin < 0 || rect.top + rect.height + margin < 0) return false;
    return true;
}
