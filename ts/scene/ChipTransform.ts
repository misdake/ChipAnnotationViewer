import { AABB } from "../util/AABB";
import { Position } from "../util/Transform";

export type QuarterTurn = 0 | 1 | 2 | 3;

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

    public constructor(x: number = 0, y: number = 0, scale: number = 1, rotation: number = 0) {
        this.x = Number.isFinite(x) ? x : 0;
        this.y = Number.isFinite(y) ? y : 0;
        this.scale = Number.isFinite(scale) && scale > 0 ? scale : 1;
        this.rotation = normalizeQuarterTurns(rotation);
    }

    public localToWorld(lx: number, ly: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        return new Position(
            (cos * lx - sin * ly) * this.scale + this.x,
            (sin * lx + cos * ly) * this.scale + this.y,
        );
    }

    public worldToLocal(wx: number, wy: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const dx = (wx - this.x) / this.scale;
        const dy = (wy - this.y) / this.scale;
        return new Position(
            cos * dx + sin * dy,
            -sin * dx + cos * dy,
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

    public clone(): ChipTransform {
        return new ChipTransform(this.x, this.y, this.scale, this.rotation);
    }
}
