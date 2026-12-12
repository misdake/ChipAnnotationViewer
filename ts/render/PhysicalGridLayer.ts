import { CanvasSource, Container, Graphics, Texture, TilingSprite } from 'pixi.js';
import { Projection2D } from '../scene/Projection2D';
import { computeGridSpec, GridLayer, GridSettings, parseHexColorNumber } from './CanvasViewSettings';

const DASH_TEX_LENGTH = 256;
const DASH_TEX_THICKNESS = 4;
const DASH_SOLID_RATIO = 0.6;
const MAX_LINES_PER_AXIS = 256;
const MAX_DOT_INTERSECTIONS = 3500;

interface DashTexturePair {
    horizontalSource: CanvasSource;
    verticalSource: CanvasSource;
    horizontal: Texture;
    vertical: Texture;
}

function createDashCanvas(width: number, height: number, horizontal: boolean): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#ffffff';
        const solidLen = Math.round(DASH_TEX_LENGTH * DASH_SOLID_RATIO);
        if (horizontal) {
            ctx.fillRect(0, 0, solidLen, height);
        } else {
            ctx.fillRect(0, 0, width, solidLen);
        }
    }
    return canvas;
}

function alignPixelCenter(coord: number, lineWidth: number): number {
    const rounded = Math.round(coord);
    return (lineWidth & 1) === 1 ? rounded + 0.5 : rounded;
}

function positiveMod(value: number, period: number): number {
    if (!(period > 0) || !Number.isFinite(value)) return 0;
    const m = value % period;
    return m < 0 ? m + period : m;
}

export class PhysicalGridLayer {
    public readonly root: Container = new Container();
    private readonly solidGraphics: Graphics = new Graphics();
    private readonly dashContainer: Container = new Container();
    private readonly dashPool: TilingSprite[] = [];
    private dashTextures: DashTexturePair | null = null;
    private dashUsed: number = 0;

    public constructor() {
        this.root.addChild(this.solidGraphics);
        this.root.addChild(this.dashContainer);
    }

    private ensureDashTextures(): DashTexturePair {
        if (this.dashTextures) return this.dashTextures;
        const hCanvas = createDashCanvas(DASH_TEX_LENGTH, DASH_TEX_THICKNESS, true);
        const vCanvas = createDashCanvas(DASH_TEX_THICKNESS, DASH_TEX_LENGTH, false);
        const horizontalSource = new CanvasSource({
            resource: hCanvas,
            addressMode: 'repeat',
            scaleMode: 'linear',
            autoGenerateMipmaps: true,
        });
        const verticalSource = new CanvasSource({
            resource: vCanvas,
            addressMode: 'repeat',
            scaleMode: 'linear',
            autoGenerateMipmaps: true,
        });
        this.dashTextures = {
            horizontalSource,
            verticalSource,
            horizontal: new Texture({ source: horizontalSource }),
            vertical: new Texture({ source: verticalSource }),
        };
        return this.dashTextures;
    }

    private borrowDashSprite(texture: Texture): TilingSprite {
        if (this.dashUsed < this.dashPool.length) {
            const sprite = this.dashPool[this.dashUsed++];
            if (sprite.texture !== texture) {
                sprite.texture = texture;
            }
            sprite.visible = true;
            return sprite;
        }
        const sprite = new TilingSprite({
            texture,
            width: 1,
            height: 1,
        });
        this.dashPool.push(sprite);
        this.dashContainer.addChild(sprite);
        this.dashUsed++;
        return sprite;
    }

    private beginDashFrame(): void {
        this.dashUsed = 0;
    }

    private finishDashFrame(): void {
        for (let i = this.dashUsed; i < this.dashPool.length; i++) {
            this.dashPool[i].visible = false;
        }
    }

    public sync(
        worldProjection: Projection2D,
        screenWidth: number,
        screenHeight: number,
        dpr: number,
        grid: GridSettings,
        targetLayer: GridLayer,
    ): void {
        this.solidGraphics.clear();
        this.beginDashFrame();

        if (!grid.enabled || grid.layer !== targetLayer || screenWidth <= 0 || screenHeight <= 0) {
            this.finishDashFrame();
            this.root.visible = false;
            return;
        }

        const spec = computeGridSpec(worldProjection.getScale(), dpr, grid);
        if (!spec) {
            this.finishDashFrame();
            this.root.visible = false;
            return;
        }

        const topLeft = worldProjection.toLocal(0, 0);
        const bottomRight = worldProjection.toLocal(screenWidth, screenHeight);
        const minX = Math.min(topLeft.x, bottomRight.x);
        const maxX = Math.max(topLeft.x, bottomRight.x);
        const minY = Math.min(topLeft.y, bottomRight.y);
        const maxY = Math.max(topLeft.y, bottomRight.y);
        if (![minX, maxX, minY, maxY].every(Number.isFinite)) {
            this.finishDashFrame();
            this.root.visible = false;
            return;
        }

        this.root.visible = true;
        const safeDpr = Math.max(1, Number.isFinite(dpr) && dpr > 0 ? dpr : 1);
        const colorNum = parseHexColorNumber(grid.color, 0x94a3b8);
        const baseAlpha = Math.max(0.05, Math.min(1, grid.opacity));
        const majorAlpha = baseAlpha * spec.majorAlphaFactor;
        const minorAlpha = baseAlpha * spec.minorAlphaFactor;

        const majorWidth = Math.max(1, Math.round(safeDpr));
        const minorWidth = Math.max(1, Math.round(safeDpr * 0.6));

        const scale = worldProjection.getScale();
        const originScreen = worldProjection.toScreen(0, 0);

        const majorStartX = Math.floor(minX / spec.majorStepMm);
        const majorEndX = Math.ceil(maxX / spec.majorStepMm);
        const majorStartY = Math.floor(minY / spec.majorStepMm);
        const majorEndY = Math.ceil(maxY / spec.majorStepMm);
        if (
            majorEndX - majorStartX > MAX_LINES_PER_AXIS
            || majorEndY - majorStartY > MAX_LINES_PER_AXIS
        ) {
            this.finishDashFrame();
            this.root.visible = false;
            return;
        }

        const hasMinor = spec.minorStepMm !== null && minorAlpha > 0.005;
        let minorStartX = 0;
        let minorEndX = -1;
        let minorStartY = 0;
        let minorEndY = -1;
        if (hasMinor && spec.minorStepMm !== null) {
            minorStartX = Math.floor(minX / spec.minorStepMm);
            minorEndX = Math.ceil(maxX / spec.minorStepMm);
            minorStartY = Math.floor(minY / spec.minorStepMm);
            minorEndY = Math.ceil(maxY / spec.minorStepMm);
        }
        const renderMinor = hasMinor
            && minorEndX - minorStartX <= MAX_LINES_PER_AXIS
            && minorEndY - minorStartY <= MAX_LINES_PER_AXIS;

        if (grid.style === 'solid') {
            this.solidGraphics.visible = true;
            this.dashContainer.visible = false;
            if (renderMinor && spec.minorStepMm !== null) {
                for (let ix = minorStartX; ix <= minorEndX; ix++) {
                    if (ix % spec.subdivisions === 0) continue;
                    const sx = alignPixelCenter(originScreen.x + ix * spec.minorStepMm * scale, minorWidth);
                    this.solidGraphics.moveTo(sx, 0).lineTo(sx, screenHeight);
                }
                for (let iy = minorStartY; iy <= minorEndY; iy++) {
                    if (iy % spec.subdivisions === 0) continue;
                    const sy = alignPixelCenter(originScreen.y + iy * spec.minorStepMm * scale, minorWidth);
                    this.solidGraphics.moveTo(0, sy).lineTo(screenWidth, sy);
                }
                this.solidGraphics.stroke({ width: minorWidth, color: colorNum, alpha: minorAlpha });
            }

            for (let ix = majorStartX; ix <= majorEndX; ix++) {
                const sx = alignPixelCenter(originScreen.x + ix * spec.majorStepMm * scale, majorWidth);
                this.solidGraphics.moveTo(sx, 0).lineTo(sx, screenHeight);
            }
            for (let iy = majorStartY; iy <= majorEndY; iy++) {
                const sy = alignPixelCenter(originScreen.y + iy * spec.majorStepMm * scale, majorWidth);
                this.solidGraphics.moveTo(0, sy).lineTo(screenWidth, sy);
            }
            this.solidGraphics.stroke({ width: majorWidth, color: colorNum, alpha: majorAlpha });
        } else if (grid.style === 'dashed') {
            this.solidGraphics.visible = false;
            this.dashContainer.visible = true;
            const pair = this.ensureDashTextures();
            const majorPeriod = Math.max(8, Math.round(12 * safeDpr));
            const minorPeriod = Math.max(6, Math.round(8 * safeDpr));

            if (renderMinor && spec.minorStepMm !== null) {
                const phaseX = positiveMod(originScreen.x, minorPeriod);
                const phaseY = positiveMod(originScreen.y, minorPeriod);
                for (let ix = minorStartX; ix <= minorEndX; ix++) {
                    if (ix % spec.subdivisions === 0) continue;
                    const sx = alignPixelCenter(originScreen.x + ix * spec.minorStepMm * scale, minorWidth);
                    const sprite = this.borrowDashSprite(pair.vertical);
                    sprite.position.set(Math.round(sx - minorWidth * 0.5), 0);
                    sprite.width = minorWidth;
                    sprite.height = screenHeight;
                    sprite.tileScale.set(minorWidth / DASH_TEX_THICKNESS, minorPeriod / DASH_TEX_LENGTH);
                    sprite.tilePosition.set(0, phaseY);
                    sprite.tint = colorNum;
                    sprite.alpha = minorAlpha;
                }
                for (let iy = minorStartY; iy <= minorEndY; iy++) {
                    if (iy % spec.subdivisions === 0) continue;
                    const sy = alignPixelCenter(originScreen.y + iy * spec.minorStepMm * scale, minorWidth);
                    const sprite = this.borrowDashSprite(pair.horizontal);
                    sprite.position.set(0, Math.round(sy - minorWidth * 0.5));
                    sprite.width = screenWidth;
                    sprite.height = minorWidth;
                    sprite.tileScale.set(minorPeriod / DASH_TEX_LENGTH, minorWidth / DASH_TEX_THICKNESS);
                    sprite.tilePosition.set(phaseX, 0);
                    sprite.tint = colorNum;
                    sprite.alpha = minorAlpha;
                }
            }

            const majorPhaseX = positiveMod(originScreen.x, majorPeriod);
            const majorPhaseY = positiveMod(originScreen.y, majorPeriod);
            for (let ix = majorStartX; ix <= majorEndX; ix++) {
                const sx = alignPixelCenter(originScreen.x + ix * spec.majorStepMm * scale, majorWidth);
                const sprite = this.borrowDashSprite(pair.vertical);
                sprite.position.set(Math.round(sx - majorWidth * 0.5), 0);
                sprite.width = majorWidth;
                sprite.height = screenHeight;
                sprite.tileScale.set(majorWidth / DASH_TEX_THICKNESS, majorPeriod / DASH_TEX_LENGTH);
                sprite.tilePosition.set(0, majorPhaseY);
                sprite.tint = colorNum;
                sprite.alpha = majorAlpha;
            }
            for (let iy = majorStartY; iy <= majorEndY; iy++) {
                const sy = alignPixelCenter(originScreen.y + iy * spec.majorStepMm * scale, majorWidth);
                const sprite = this.borrowDashSprite(pair.horizontal);
                sprite.position.set(0, Math.round(sy - majorWidth * 0.5));
                sprite.width = screenWidth;
                sprite.height = majorWidth;
                sprite.tileScale.set(majorPeriod / DASH_TEX_LENGTH, majorWidth / DASH_TEX_THICKNESS);
                sprite.tilePosition.set(majorPhaseX, 0);
                sprite.tint = colorNum;
                sprite.alpha = majorAlpha;
            }
        } else {
            this.solidGraphics.visible = true;
            this.dashContainer.visible = false;

            const minorCount = renderMinor
                ? (minorEndX - minorStartX + 1) * (minorEndY - minorStartY + 1)
                : 0;
            if (renderMinor && spec.minorStepMm !== null && minorCount <= MAX_DOT_INTERSECTIONS) {
                const dotSize = minorWidth;
                const half = dotSize * 0.5;
                for (let ix = minorStartX; ix <= minorEndX; ix++) {
                    const isMajorX = ix % spec.subdivisions === 0;
                    const sx = alignPixelCenter(originScreen.x + ix * spec.minorStepMm * scale, dotSize);
                    for (let iy = minorStartY; iy <= minorEndY; iy++) {
                        if (isMajorX && iy % spec.subdivisions === 0) continue;
                        const sy = alignPixelCenter(originScreen.y + iy * spec.minorStepMm * scale, dotSize);
                        this.solidGraphics.rect(sx - half, sy - half, dotSize, dotSize);
                    }
                }
                this.solidGraphics.fill({ color: colorNum, alpha: minorAlpha });
            }

            const arm = Math.max(2, Math.round(2.5 * safeDpr));
            const halfThick = majorWidth * 0.5;
            for (let ix = majorStartX; ix <= majorEndX; ix++) {
                const sx = alignPixelCenter(originScreen.x + ix * spec.majorStepMm * scale, majorWidth);
                for (let iy = majorStartY; iy <= majorEndY; iy++) {
                    const sy = alignPixelCenter(originScreen.y + iy * spec.majorStepMm * scale, majorWidth);
                    this.solidGraphics.rect(sx - arm, sy - halfThick, arm * 2, majorWidth);
                    this.solidGraphics.rect(sx - halfThick, sy - arm, majorWidth, arm * 2);
                }
            }
            this.solidGraphics.fill({ color: colorNum, alpha: majorAlpha });
        }

        this.finishDashFrame();
    }

    public dispose(): void {
        for (const sprite of this.dashPool) {
            if (!sprite.destroyed) sprite.destroy({ texture: false, textureSource: false });
        }
        this.dashPool.length = 0;

        if (this.dashTextures) {
            if (!this.dashTextures.horizontal.destroyed) this.dashTextures.horizontal.destroy(false);
            if (!this.dashTextures.vertical.destroyed) this.dashTextures.vertical.destroy(false);
            if (!this.dashTextures.horizontalSource.destroyed) this.dashTextures.horizontalSource.destroy();
            if (!this.dashTextures.verticalSource.destroyed) this.dashTextures.verticalSource.destroy();
            this.dashTextures = null;
        }

        if (!this.solidGraphics.destroyed) this.solidGraphics.destroy();
        if (!this.dashContainer.destroyed) this.dashContainer.destroy({ children: false });
        this.root.removeFromParent();
        if (!this.root.destroyed) this.root.destroy({ children: false });
    }
}
