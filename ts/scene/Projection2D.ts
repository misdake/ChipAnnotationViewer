import { AABB } from "../util/AABB";
import { Position } from "../util/Transform";
import { ChipTransform } from "./ChipTransform";

export interface Projection2D {
    readonly scale: number;
    readonly tx: number;
    readonly ty: number;

    getScale(): number;
    getZoom(): number;
    getTransform(): { scale: number; tx: number; ty: number };
    toScreen(x: number, y: number): Position;
    toLocal(screenX: number, screenY: number): Position;
    sizeToScreen(size: number): number;
    sizeToLocal(screenSize: number): number;
    localAABBInScreen(aabb: AABB): boolean;
}

export function computeTileLevel(zoom: number, maxLevel: number): number {
    return Math.min(Math.max(Math.round(zoom), 0), maxLevel);
}

export class AffineProjection2D implements Projection2D {
    public scale: number = 1;
    public tx: number = 0;
    public ty: number = 0;
    private screenWidth: number = 1;
    private screenHeight: number = 1;

    public set(scale: number, tx: number, ty: number, screenWidth: number, screenHeight: number): void {
        this.scale = scale;
        this.tx = tx;
        this.ty = ty;
        this.screenWidth = screenWidth;
        this.screenHeight = screenHeight;
    }

    public composeFrom(viewportProjection: Projection2D, chipTransform: ChipTransform, screenWidth: number, screenHeight: number): void {
        this.scale = viewportProjection.scale * chipTransform.scale;
        this.tx = chipTransform.x * viewportProjection.scale + viewportProjection.tx;
        this.ty = chipTransform.y * viewportProjection.scale + viewportProjection.ty;
        this.screenWidth = screenWidth;
        this.screenHeight = screenHeight;
    }

    public getScale(): number {
        return this.scale;
    }

    public getZoom(): number {
        return Math.log2(1.0 / this.scale);
    }

    public getTransform(): { scale: number; tx: number; ty: number } {
        return { scale: this.scale, tx: this.tx, ty: this.ty };
    }

    public toScreen(x: number, y: number): Position {
        return new Position(x * this.scale + this.tx, y * this.scale + this.ty);
    }

    public toLocal(screenX: number, screenY: number): Position {
        return new Position((screenX - this.tx) / this.scale, (screenY - this.ty) / this.scale);
    }

    public sizeToScreen(size: number): number {
        return size * this.scale;
    }

    public sizeToLocal(screenSize: number): number {
        return screenSize / this.scale;
    }

    public localAABBInScreen(aabb: AABB): boolean {
        const x1 = aabb.x1 * this.scale + this.tx;
        const y1 = aabb.y1 * this.scale + this.ty;
        const x2 = aabb.x2 * this.scale + this.tx;
        const y2 = aabb.y2 * this.scale + this.ty;

        return !(x2 < 0 || x1 > this.screenWidth || y2 < 0 || y1 > this.screenHeight);
    }
}
