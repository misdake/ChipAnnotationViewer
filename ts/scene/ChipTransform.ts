import { AABB } from "../util/AABB";
import { Position } from "../util/Transform";

export class ChipTransform {
    public x: number;
    public y: number;
    public scale: number;

    public constructor(x: number = 0, y: number = 0, scale: number = 1) {
        this.x = Number.isFinite(x) ? x : 0;
        this.y = Number.isFinite(y) ? y : 0;
        this.scale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    }

    public localToWorld(lx: number, ly: number): Position {
        return new Position(lx * this.scale + this.x, ly * this.scale + this.y);
    }

    public worldToLocal(wx: number, wy: number): Position {
        return new Position((wx - this.x) / this.scale, (wy - this.y) / this.scale);
    }

    public localAABBToWorld(aabb: AABB): AABB {
        return new AABB(
            aabb.x1 * this.scale + this.x,
            aabb.y1 * this.scale + this.y,
            aabb.x2 * this.scale + this.x,
            aabb.y2 * this.scale + this.y,
        );
    }

    public worldAABBToLocal(aabb: AABB): AABB {
        return new AABB(
            (aabb.x1 - this.x) / this.scale,
            (aabb.y1 - this.y) / this.scale,
            (aabb.x2 - this.x) / this.scale,
            (aabb.y2 - this.y) / this.scale,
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

    public setScale(scale: number): void {
        if (Number.isFinite(scale) && scale > 0) {
            this.scale = scale;
        }
    }

    public clone(): ChipTransform {
        return new ChipTransform(this.x, this.y, this.scale);
    }
}
