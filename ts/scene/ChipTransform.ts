import { AABB } from "../util/AABB";
import { Position } from "../util/Transform";

export type QuarterTurn = 0 | 1 | 2 | 3;

export const MIN_CHIP_SCALE = 0.01;
export const MAX_CHIP_SCALE = 100;
export const CHIP_SCALE_EPSILON = 1e-6;

export function normalizeChipScale(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
        return 1;
    }
    const clamped = Math.max(MIN_CHIP_SCALE, Math.min(MAX_CHIP_SCALE, value));
    return Math.abs(clamped - 1) <= CHIP_SCALE_EPSILON ? 1 : clamped;
}

const QUARTER_TURN_COS_SIN: ReadonlyArray<{ cos: number; sin: number }> = [
    { cos: 1, sin: 0 },
    { cos: 0, sin: 1 },
    { cos: -1, sin: 0 },
    { cos: 0, sin: -1 },
];

export function normalizeQuarterTurns(turns: number): QuarterTurn {
    if (!Number.isFinite(turns)) return 0;
    return (((Math.round(turns) % 4) + 4) % 4) as QuarterTurn;
}

export function quarterTurnCosSin(rotation: QuarterTurn): { cos: number; sin: number } {
    return QUARTER_TURN_COS_SIN[rotation];
}

export class ChipTransform {
    public x: number;
    public y: number;
    public scale: number;
    public rotation: QuarterTurn;
    public flipX: boolean;

    public constructor(
        x: number = 0,
        y: number = 0,
        scale: number = 1,
        rotation: number = 0,
        flipX: boolean = false,
    ) {
        this.x = Number.isFinite(x) ? x : 0;
        this.y = Number.isFinite(y) ? y : 0;
        this.scale = Number.isFinite(scale) && scale > 0 ? scale : 1;
        this.rotation = normalizeQuarterTurns(rotation);
        this.flipX = !!flipX;
    }

    public localToWorld(lx: number, ly: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const sx = this.flipX ? -lx : lx;
        return new Position(
            (cos * sx - sin * ly) * this.scale + this.x,
            (sin * sx + cos * ly) * this.scale + this.y,
        );
    }

    public worldToLocal(wx: number, wy: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const dx = (wx - this.x) / this.scale;
        const dy = (wy - this.y) / this.scale;
        const rx = cos * dx + sin * dy;
        const ry = -sin * dx + cos * dy;
        return new Position(
            this.flipX ? -rx : rx,
            ry,
        );
    }

    public localAABBToWorld(aabb: AABB): AABB {
        const p1 = this.localToWorld(aabb.x1, aabb.y1);
        const p2 = this.localToWorld(aabb.x2, aabb.y2);
        return new AABB(
            Math.min(p1.x, p2.x),
            Math.min(p1.y, p2.y),
            Math.max(p1.x, p2.x),
            Math.max(p1.y, p2.y),
        );
    }

    public worldAABBToLocal(aabb: AABB): AABB {
        const p1 = this.worldToLocal(aabb.x1, aabb.y1);
        const p2 = this.worldToLocal(aabb.x2, aabb.y2);
        return new AABB(
            Math.min(p1.x, p2.x),
            Math.min(p1.y, p2.y),
            Math.max(p1.x, p2.x),
            Math.max(p1.y, p2.y),
        );
    }

    public moveWorld(dx: number, dy: number): void {
        this.x += dx;
        this.y += dy;
    }

    public setPosition(x: number, y: number): void {
        if (Number.isFinite(x)) this.x = x;
        if (Number.isFinite(y)) this.y = y;
    }

    public alignLocalAABBTopLeftTo(localAABB: AABB, targetX: number = 0, targetY: number = 0): void {
        this.setPosition(0, 0);
        const box = this.localAABBToWorld(localAABB);
        const nx = targetX - box.x1;
        const ny = targetY - box.y1;
        this.setPosition(nx === 0 ? 0 : nx, ny === 0 ? 0 : ny);
    }

    public setScale(scale: number): void {
        if (Number.isFinite(scale) && scale > 0) {
            this.scale = scale;
        }
    }

    public setRotation(rotation: number): void {
        this.rotation = normalizeQuarterTurns(rotation);
    }

    public rotateBy(deltaQuarterTurns: number): void {
        this.rotation = normalizeQuarterTurns(this.rotation + deltaQuarterTurns);
    }

    public setFlipX(flipX: boolean): void {
        this.flipX = !!flipX;
    }

    public flipWorldX(): void {
        this.rotation = normalizeQuarterTurns(-this.rotation);
        this.flipX = !this.flipX;
    }

    public flipWorldY(): void {
        this.rotation = normalizeQuarterTurns(2 - this.rotation);
        this.flipX = !this.flipX;
    }

    public clone(): ChipTransform {
        return new ChipTransform(this.x, this.y, this.scale, this.rotation, this.flipX);
    }
}
