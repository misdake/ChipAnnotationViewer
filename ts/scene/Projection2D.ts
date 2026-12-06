import { AABB } from "../util/AABB";
import { Position } from "../util/Transform";
import { ChipTransform, normalizeQuarterTurns, quarterTurnCosSin, QuarterTurn } from "./ChipTransform";

export interface Projection2D {
    readonly scale: number;
    readonly tx: number;
    readonly ty: number;
    readonly rotation: QuarterTurn;
    readonly flipX: boolean;

    getScale(): number;
    getZoom(): number;
    getRotation(): QuarterTurn;
    getFlipX(): boolean;
    getTransform(): { scale: number; tx: number; ty: number };
    getMatrix(): { a: number; b: number; c: number; d: number; e: number; f: number };
    toScreen(x: number, y: number): Position;
    toLocal(screenX: number, screenY: number): Position;
    screenDeltaToLocal(dxScreen: number, dyScreen: number): Position;
    sizeToScreen(size: number): number;
    sizeToLocal(screenSize: number): number;
    localAABBInScreen(aabb: AABB): boolean;
}

export function computeTileLevel(zoom: number, maxLevel: number): number {
    return Math.min(Math.max(Math.round(zoom), 0), maxLevel);
}

export function snapNearPowerOfTwo(scale: number, relTolerance: number = 1e-12): number {
    if (!(scale > 0) || !Number.isFinite(scale)) return scale;
    const exp = Math.round(Math.log2(scale));
    const exact = Math.pow(2, exp);
    if (!(exact > 0) || !Number.isFinite(exact)) return scale;
    return Math.abs(scale / exact - 1) < relTolerance ? exact : scale;
}

export class AffineProjection2D implements Projection2D {
    public scale: number = 1;
    public tx: number = 0;
    public ty: number = 0;
    public rotation: QuarterTurn = 0;
    public flipX: boolean = false;
    private screenWidth: number = 1;
    private screenHeight: number = 1;

    public set(
        scale: number,
        tx: number,
        ty: number,
        screenWidth: number,
        screenHeight: number,
        rotation: number = 0,
        flipX: boolean = false,
    ): void {
        this.scale = scale;
        this.tx = tx;
        this.ty = ty;
        this.rotation = normalizeQuarterTurns(rotation);
        this.flipX = !!flipX;
        this.screenWidth = screenWidth;
        this.screenHeight = screenHeight;
    }

    public composeFrom(viewportProjection: Projection2D, chipTransform: ChipTransform, screenWidth: number, screenHeight: number): void {
        const vpRot = viewportProjection.getRotation();
        const vpFlip = viewportProjection.getFlipX();
        const origin = viewportProjection.toScreen(chipTransform.x, chipTransform.y);
        this.scale = viewportProjection.scale * chipTransform.scale;
        if (vpFlip) {
            this.rotation = normalizeQuarterTurns(vpRot - chipTransform.rotation);
            this.flipX = !chipTransform.flipX;
        } else {
            this.rotation = normalizeQuarterTurns(vpRot + chipTransform.rotation);
            this.flipX = chipTransform.flipX;
        }
        this.tx = origin.x;
        this.ty = origin.y;
        this.screenWidth = screenWidth;
        this.screenHeight = screenHeight;
    }

    public getScale(): number {
        return this.scale;
    }

    public getZoom(): number {
        return Math.log2(1.0 / this.scale);
    }

    public getRotation(): QuarterTurn {
        return this.rotation;
    }

    public getFlipX(): boolean {
        return this.flipX;
    }

    public getTransform(): { scale: number; tx: number; ty: number } {
        return { scale: this.scale, tx: this.tx, ty: this.ty };
    }

    public getMatrix(): { a: number; b: number; c: number; d: number; e: number; f: number } {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const xSign = this.flipX ? -1 : 1;
        return {
            a: cos * xSign * this.scale,
            b: sin * xSign * this.scale,
            c: -sin * this.scale,
            d: cos * this.scale,
            e: this.tx,
            f: this.ty,
        };
    }

    public toScreen(x: number, y: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const sx = this.flipX ? -x : x;
        return new Position(
            (cos * sx - sin * y) * this.scale + this.tx,
            (sin * sx + cos * y) * this.scale + this.ty,
        );
    }

    public toLocal(screenX: number, screenY: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const dx = (screenX - this.tx) / this.scale;
        const dy = (screenY - this.ty) / this.scale;
        const rx = cos * dx + sin * dy;
        const ry = -sin * dx + cos * dy;
        return new Position(
            this.flipX ? -rx : rx,
            ry,
        );
    }

    public screenDeltaToLocal(dxScreen: number, dyScreen: number): Position {
        const { cos, sin } = quarterTurnCosSin(this.rotation);
        const rx = (cos * dxScreen + sin * dyScreen) / this.scale;
        const ry = (-sin * dxScreen + cos * dyScreen) / this.scale;
        return new Position(
            this.flipX ? -rx : rx,
            ry,
        );
    }

    public sizeToScreen(size: number): number {
        return size * this.scale;
    }

    public sizeToLocal(screenSize: number): number {
        return screenSize / this.scale;
    }

    public localAABBInScreen(aabb: AABB): boolean {
        const p1 = this.toScreen(aabb.x1, aabb.y1);
        const p2 = this.toScreen(aabb.x2, aabb.y2);
        const minX = Math.min(p1.x, p2.x);
        const maxX = Math.max(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxY = Math.max(p1.y, p2.y);

        return !(maxX < 0 || minX > this.screenWidth || maxY < 0 || minY > this.screenHeight);
    }
}
