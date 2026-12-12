import { AABB } from "../util/AABB";
import { Position } from "../util/Transform";
import { AffineProjection2D } from "./Projection2D";

export interface ViewportSurface {
    getWidth(): number;
    getHeight(): number;
}

export interface ViewportBoundsItem {
    getWorldAABB(): AABB;
    getScaleMinForViewport(): number;
    getScaleMaxForViewport(): number;
}

export class BoardViewport {
    public static readonly ZOOM_STEP: number = Math.sqrt(2);

    private surface: ViewportSurface = null;
    private scale: number = 1;
    private scaleMin: number = 1 / 16;
    private scaleMax: number = 4;
    private readonly position: Position = new Position(0, 0);
    private contentBounds: AABB = null;
    private extraBounds: AABB = null;
    private fitBounds: AABB = null;
    private panBounds: AABB = null;

    public readonly worldProjection: AffineProjection2D = new AffineProjection2D();

    public attach(surface: ViewportSurface): void {
        this.surface = surface;
    }

    public getViewportWidth(): number {
        return this.surface ? this.surface.getWidth() : 1;
    }

    public getViewportHeight(): number {
        return this.surface ? this.surface.getHeight() : 1;
    }

    public updateBounds(items: readonly ViewportBoundsItem[]): void {
        if (!items || items.length === 0) {
            this.contentBounds = null;
            this.scaleMin = 1 / 16;
            this.scaleMax = 4;
            return;
        }

        const bounds: AABB[] = [];
        let minScale = Infinity;
        let maxScale = -Infinity;
        for (const item of items) {
            const box = item.getWorldAABB();
            if (box) bounds.push(box);
            const itemMin = item.getScaleMinForViewport();
            const itemMax = item.getScaleMaxForViewport();
            if (Number.isFinite(itemMin) && itemMin > 0) minScale = Math.min(minScale, itemMin);
            if (Number.isFinite(itemMax) && itemMax > 0) maxScale = Math.max(maxScale, itemMax);
        }

        this.contentBounds = bounds.length > 0 ? AABB.combineAll(bounds) : null;
        this.scaleMin = Number.isFinite(minScale) ? minScale : 1 / 16;
        this.scaleMax = Number.isFinite(maxScale) ? maxScale : 4;
    }

    public getContentBounds(): AABB {
        return this.contentBounds;
    }

    public setExtraBounds(bounds: AABB | null): void {
        if (!bounds || ![bounds.x1, bounds.y1, bounds.x2, bounds.y2].every(Number.isFinite)) {
            this.extraBounds = null;
            return;
        }
        this.extraBounds = new AABB(
            Math.min(bounds.x1, bounds.x2),
            Math.min(bounds.y1, bounds.y2),
            Math.max(bounds.x1, bounds.x2),
            Math.max(bounds.y1, bounds.y2),
        );
    }

    public getExtraBounds(): AABB {
        return this.extraBounds;
    }

    public setFitBounds(bounds: AABB | null): void {
        if (!bounds || ![bounds.x1, bounds.y1, bounds.x2, bounds.y2].every(Number.isFinite)) {
            this.fitBounds = null;
            return;
        }
        this.fitBounds = new AABB(
            Math.min(bounds.x1, bounds.x2),
            Math.min(bounds.y1, bounds.y2),
            Math.max(bounds.x1, bounds.x2),
            Math.max(bounds.y1, bounds.y2),
        );
    }

    public getFitBounds(): AABB {
        return this.fitBounds;
    }

    public setPanBounds(bounds: AABB | null): void {
        if (!bounds || ![bounds.x1, bounds.y1, bounds.x2, bounds.y2].every(Number.isFinite)) {
            this.panBounds = null;
            return;
        }
        this.panBounds = new AABB(
            Math.min(bounds.x1, bounds.x2),
            Math.min(bounds.y1, bounds.y2),
            Math.max(bounds.x1, bounds.x2),
            Math.max(bounds.y1, bounds.y2),
        );
    }

    public getPanBounds(): AABB {
        const base = this.panBounds || this.contentBounds;
        if (base && this.extraBounds) {
            return AABB.combineAll([base, this.extraBounds]);
        }
        return base || this.extraBounds;
    }

    public moveWorld(dx: number, dy: number): void {
        this.position.x += dx;
        this.position.y += dy;
        this.clampPosition();
    }

    public setCenterWorld(x: number, y: number): void {
        if (Number.isFinite(x)) this.position.x = x;
        if (Number.isFinite(y)) this.position.y = y;
        this.clampPosition();
    }

    public panByScreenDelta(dxScreen: number, dyScreen: number): void {
        this.moveWorld(-dxScreen / this.scale, -dyScreen / this.scale);
    }

    private clampPosition(): void {
        const bounds = this.getPanBounds();
        if (!bounds) return;
        this.position.x = Math.min(Math.max(this.position.x, bounds.x1), bounds.x2);
        this.position.y = Math.min(Math.max(this.position.y, bounds.y1), bounds.y2);
    }

    public getZoom(): number {
        return this.scaleToZoom(this.scale);
    }

    public changeZoomBy(amount: number): void {
        this.setZoomTo(this.getZoom() + amount);
    }

    public setZoomTo(zoom: number): void {
        this.setScaleTo(this.zoomToScale(zoom));
    }

    public getScale(): number {
        return this.scale;
    }

    public getScaleMin(): number {
        let panFit = 0;
        if (this.surface) {
            const bounds = this.getPanBounds();
            if (bounds) {
                const w = bounds.x2 - bounds.x1;
                const h = bounds.y2 - bounds.y1;
                if (w > 0 && h > 0) {
                    const candidate = Math.min(
                        this.surface.getWidth() / w,
                        this.surface.getHeight() / h,
                    );
                    if (Number.isFinite(candidate) && candidate > 0) {
                        panFit = candidate;
                    }
                }
            }
        }
        if (this.panBounds) {
            const fitScale = this.getFitScale();
            const targetFit = Math.min(this.scaleMax, fitScale, panFit > 0 ? panFit : Infinity);
            let min = Math.min(targetFit, Math.max(this.scaleMin, targetFit * 0.5));
            if (this.extraBounds && panFit > 0) {
                min = Math.min(min, panFit * 0.5);
            }
            return min;
        }
        let min = Math.min(this.scaleMin, this.getFitScale());
        if (this.surface && this.extraBounds && panFit > 0) {
            min = Math.min(min, panFit * 0.5);
        }
        return min;
    }

    public getScaleMax(): number {
        return this.scaleMax;
    }

    public changeScaleBy(ratio: number): void {
        this.setScaleTo(this.scale * ratio);
    }

    public setScaleTo(scale: number): void {
        this.scale = scale;
        this.clampScale();
    }

    public setScaleAroundScreenPoint(scale: number, screenX: number, screenY: number): void {
        this.sync();
        const pointBefore = this.worldProjection.toLocal(screenX, screenY);
        this.setScaleTo(scale);
        this.sync();
        const pointAfter = this.worldProjection.toLocal(screenX, screenY);
        this.moveWorld(pointBefore.x - pointAfter.x, pointBefore.y - pointAfter.y);
    }

    public changeScaleAroundScreenPoint(ratio: number, screenX: number, screenY: number): void {
        this.setScaleAroundScreenPoint(this.scale * ratio, screenX, screenY);
    }

    public fitAll(): void {
        const target = this.fitBounds || this.contentBounds;
        if (!this.surface || !target) return;
        this.position.x = target.centerX;
        this.position.y = target.centerY;
        this.setScaleTo(this.getFitScale());
    }

    public fitToWorldAABB(aabb: AABB, padding: number = 48): boolean {
        if (!this.surface || !aabb) return false;
        const values = [aabb.x1, aabb.y1, aabb.x2, aabb.y2];
        if (!values.every(Number.isFinite) || aabb.x2 < aabb.x1 || aabb.y2 < aabb.y1) return false;

        const availableWidth = Math.max(1, this.surface.getWidth() - padding * 2);
        const availableHeight = Math.max(1, this.surface.getHeight() - padding * 2);
        const width = Math.max(0, aabb.x2 - aabb.x1);
        const height = Math.max(0, aabb.y2 - aabb.y1);
        const scaleX = width > 0 ? availableWidth / width : this.scaleMax;
        const scaleY = height > 0 ? availableHeight / height : this.scaleMax;

        this.position.x = aabb.centerX;
        this.position.y = aabb.centerY;
        this.setScaleTo(Math.min(scaleX, scaleY));
        this.clampPosition();
        return true;
    }

    public getVisibleWorldAABB(): AABB {
        if (!this.surface) return null;
        this.sync();
        const topLeft = this.worldProjection.toLocal(0, 0);
        const bottomRight = this.worldProjection.toLocal(this.surface.getWidth(), this.surface.getHeight());
        return new AABB(topLeft.x, topLeft.y, bottomRight.x, bottomRight.y);
    }

    public sync(): void {
        if (!this.surface) return;
        this.clampPosition();
        this.clampScale();

        const w = this.surface.getWidth();
        const h = this.surface.getHeight();
        const tx = w / 2 - this.position.x * this.scale;
        const ty = h / 2 - this.position.y * this.scale;
        this.worldProjection.set(this.scale, tx, ty, w, h);
    }

    private clampScale(): void {
        this.scale = Math.min(Math.max(this.scale, this.getScaleMin()), this.scaleMax);
    }

    public getFitScale(): number {
        const target = this.fitBounds || this.contentBounds;
        if (!this.surface || !target) return this.scaleMin;
        const width = target.x2 - target.x1;
        const height = target.y2 - target.y1;
        if (width <= 0 || height <= 0) return this.scaleMin;
        return Math.min(
            this.surface.getWidth() / width,
            this.surface.getHeight() / height,
        );
    }

    private zoomToScale(zoom: number): number {
        return 1.0 / Math.pow(2, zoom);
    }

    private scaleToZoom(scale: number): number {
        return Math.log2(1.0 / scale);
    }
}
