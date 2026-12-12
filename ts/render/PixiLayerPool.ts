import { Container, Graphics, Sprite, Text, Texture } from 'pixi.js';
import { ScreenRect } from '../util/ScreenRect';

interface ClipGroup {
    container: Container;
    mask: Graphics;
}

export interface PooledText {
    readonly node: Text;
    text: string;
    styleKey: string;
}

const SHRINK_MIN_LENGTH = 64;
const SHRINK_KEEP_FLOOR = 32;
const SHRINK_LOW_WATER_FRAMES = 60;

class PoolTracker<T> {
    public readonly items: T[] = [];
    public used: number = 0;
    private lowWaterFrames: number = 0;
    private readonly destroyItem: (item: T) => void;

    public constructor(destroyItem: (item: T) => void) {
        this.destroyItem = destroyItem;
    }

    public borrow(create: () => T): T {
        if (this.used < this.items.length) {
            return this.items[this.used++];
        }
        const item = create();
        this.items.push(item);
        this.used++;
        return item;
    }

    public finishFrame(beforeShrink?: (item: T) => void): void {
        const prevUsed = this.used;
        if (beforeShrink) {
            for (let i = 0; i < prevUsed; i++) {
                beforeShrink(this.items[i]);
            }
        }
        this.used = 0;

        if (this.items.length > SHRINK_MIN_LENGTH && prevUsed < this.items.length / 4) {
            this.lowWaterFrames++;
            if (this.lowWaterFrames >= SHRINK_LOW_WATER_FRAMES) {
                const targetLength = Math.max(SHRINK_KEEP_FLOOR, prevUsed * 2);
                while (this.items.length > targetLength) {
                    const tail = this.items.pop();
                    if (tail) this.destroyItem(tail);
                }
                this.lowWaterFrames = 0;
            }
        } else {
            this.lowWaterFrames = 0;
        }
    }

    public destroyAll(): void {
        this.used = 0;
        this.lowWaterFrames = 0;
        for (const item of this.items) {
            this.destroyItem(item);
        }
        this.items.length = 0;
    }
}

export class PixiLayerPool {
    public readonly root: Container = new Container();
    public currentContainer: Container = this.root;

    private readonly sprites = new PoolTracker<Sprite>(sprite => {
        if (!sprite.destroyed) sprite.destroy({ texture: false, textureSource: false });
    });
    private readonly texts = new PoolTracker<PooledText>(item => {
        if (!item.node.destroyed) item.node.destroy();
    });
    private readonly graphics = new PoolTracker<Graphics>(g => {
        if (!g.destroyed) g.destroy();
    });
    private readonly clips = new PoolTracker<ClipGroup>(group => {
        if (!group.mask.destroyed) group.mask.destroy();
        if (!group.container.destroyed) group.container.destroy({ children: false });
    });

    private readonly activeContainers: Container[] = [];
    private readonly frameTempTextures: Texture[] = [];

    public borrowSprite(): Sprite {
        return this.sprites.borrow(() => new Sprite());
    }

    public borrowText(): PooledText {
        return this.texts.borrow(() => ({
            node: new Text({ text: '', resolution: 1, autoGenerateMipmaps: true }),
            text: '',
            styleKey: '',
        }));
    }

    public borrowGraphics(): Graphics {
        return this.graphics.borrow(() => new Graphics());
    }

    public borrowClipGroup(): ClipGroup {
        return this.clips.borrow(() => ({
            container: new Container(),
            mask: new Graphics().rect(0, 0, 1, 1).fill({ color: 0xffffff, alpha: 1 }),
        }));
    }

    public trackTempTexture(texture: Texture): void {
        this.frameTempTextures.push(texture);
    }

    public withClipRect(rect: ScreenRect, draw: () => void): void {
        if (!rect || rect.width <= 0 || rect.height <= 0) return;

        const group = this.borrowClipGroup();
        group.mask.position.set(rect.left, rect.top);
        group.mask.scale.set(rect.width, rect.height);
        group.container.addChild(group.mask);
        group.container.mask = group.mask;

        const prev = this.currentContainer;
        prev.addChild(group.container);
        this.currentContainer = group.container;
        this.activeContainers.push(group.container);
        try {
            draw();
        } finally {
            this.currentContainer = prev;
        }
    }

    public reset(): void {
        for (const container of this.activeContainers) {
            container.mask = null;
            container.removeChildren();
        }
        this.activeContainers.length = 0;
        this.root.removeChildren();
        this.currentContainer = this.root;

        for (const tex of this.frameTempTextures) {
            if (!tex.destroyed) {
                tex.destroy(false);
            }
        }
        this.frameTempTextures.length = 0;

        this.sprites.finishFrame(sprite => {
            sprite.texture = Texture.EMPTY;
        });
        this.texts.finishFrame();
        this.graphics.finishFrame();
        this.clips.finishFrame();
    }

    public destroy(): void {
        this.reset();
        this.sprites.destroyAll();
        this.texts.destroyAll();
        this.graphics.destroyAll();
        this.clips.destroyAll();
        if (!this.root.destroyed) {
            this.root.destroy({ children: false });
        }
    }
}
