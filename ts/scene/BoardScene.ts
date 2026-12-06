import { AnnotationData } from "../data/Annotation";
import { ChipContent } from "../data/Chip";
import { Drawable } from "../editable/Drawable";
import { DEFAULT_RENDER_OPTIONS, Renderer, RenderOptions } from "../Renderer";
import { AABB } from "../util/AABB";
import { BoardViewport } from "./BoardViewport";
import { ChipNode } from "./ChipNode";
import { ChipTransform } from "./ChipTransform";
import { Projection2D } from "./Projection2D";

/**
 * Owns the active board's chip nodes, viewport bounds, projections, and render options.
 */
export class BoardScene {
    public readonly viewport: BoardViewport;
    private readonly onTileLoaded: () => void;

    private nodes: ChipNode[] = [];
    private activeNode: ChipNode = null;
    private renderOptions: RenderOptions = { rotateText: DEFAULT_RENDER_OPTIONS.rotateText };

    public constructor(viewport: BoardViewport, onTileLoaded?: () => void) {
        this.viewport = viewport;
        this.onTileLoaded = onTileLoaded || (() => {});
    }

    public getNodes(): readonly ChipNode[] {
        return this.nodes;
    }

    public getActiveNode(): ChipNode {
        return this.activeNode;
    }

    public setActiveNode(node: ChipNode): void {
        if (node === null || this.nodes.indexOf(node) >= 0) {
            this.activeNode = node;
        }
    }

    public getActiveProjection(): Projection2D {
        return this.activeNode ? this.activeNode.projection : this.viewport.worldProjection;
    }

    public getRenderOptions(): RenderOptions {
        return this.renderOptions;
    }

    public getRotateText(): boolean {
        return this.renderOptions.rotateText;
    }

    public setRotateText(rotateText: boolean): boolean {
        const next = !!rotateText;
        if (this.renderOptions.rotateText === next) return false;
        this.renderOptions = { ...this.renderOptions, rotateText: next };
        return true;
    }

    public replaceWithChip(chip: ChipContent): boolean {
        if (this.activeNode && this.activeNode.chip.name === chip.name && this.nodes.length === 1) {
            return false;
        }
        this.dispose();
        const node = new ChipNode(chip);
        node.ensureTileMap(this.onTileLoaded);
        this.nodes = [node];
        this.activeNode = node;
        this.viewport.updateBounds(this.nodes);
        this.viewport.fitAll();
        return true;
    }

    public addChipNode(chip: ChipContent, transform: ChipTransform = new ChipTransform()): ChipNode {
        const node = new ChipNode(chip, transform);
        node.ensureTileMap(this.onTileLoaded);
        this.nodes.push(node);
        if (!this.activeNode) this.activeNode = node;
        this.viewport.updateBounds(this.nodes);
        return node;
    }

    public removeChipNode(node: ChipNode): boolean {
        const index = this.nodes.indexOf(node);
        if (index < 0) return false;
        this.nodes.splice(index, 1);
        node.dispose();
        if (this.activeNode === node) {
            this.activeNode = this.nodes[0] || null;
        }
        this.viewport.updateBounds(this.nodes);
        return true;
    }

    public setChipTransform(node: ChipNode, x: number, y: number, scale?: number, rotation?: number): void {
        node.transform.setPosition(x, y);
        if (scale !== undefined) node.transform.setScale(scale);
        if (rotation !== undefined) node.transform.setRotation(rotation);
        this.viewport.updateBounds(this.nodes);
    }

    public rotateChipNode(node: ChipNode, deltaQuarterTurns: number): boolean {
        if (!node) return false;
        const turns = Math.round(deltaQuarterTurns);
        if (!Number.isFinite(turns) || ((turns % 4) + 4) % 4 === 0) return false;

        this.viewport.sync();
        const fitScale = this.viewport.getFitScale();
        const wasFit = this.nodes.length === 1
            && Math.abs(this.viewport.getScale() - fitScale) / Math.max(1e-6, fitScale) <= 1e-4;
        const centerScreenX = this.viewport.getViewportWidth() / 2;
        const centerScreenY = this.viewport.getViewportHeight() / 2;
        node.syncProjection(this.viewport);
        const anchorLocal = this.viewport.worldProjection.toLocal(centerScreenX, centerScreenY);
        const anchorChipLocal = node.projection.toLocal(centerScreenX, centerScreenY);

        const localCenterX = node.chipScale.widthMm / 2;
        const localCenterY = node.chipScale.heightMm / 2;
        const oldWorldCenter = node.transform.localToWorld(localCenterX, localCenterY);

        node.transform.rotateBy(turns);
        if (this.nodes.length === 1) {
            node.transform.alignLocalAABBTopLeftTo(node.getLocalAABB(), 0, 0);
        } else {
            node.transform.setPosition(0, 0);
            const rotatedCenterOffset = node.transform.localToWorld(localCenterX, localCenterY);
            node.transform.setPosition(
                oldWorldCenter.x - rotatedCenterOffset.x,
                oldWorldCenter.y - rotatedCenterOffset.y,
            );
        }

        this.viewport.updateBounds(this.nodes);
        if (wasFit) {
            this.viewport.fitAll();
        } else if (node === this.activeNode) {
            const newWorldAnchor = node.transform.localToWorld(anchorChipLocal.x, anchorChipLocal.y);
            this.viewport.setCenterWorld(newWorldAnchor.x, newWorldAnchor.y);
        } else {
            this.viewport.setCenterWorld(anchorLocal.x, anchorLocal.y);
        }
        return true;
    }

    public rotateActiveChip(deltaQuarterTurns: number): boolean {
        if (!this.activeNode) return false;
        return this.rotateChipNode(this.activeNode, deltaQuarterTurns);
    }

    public loadActiveData(data: AnnotationData): boolean {
        if (!this.activeNode || this.activeNode.data === data) return false;
        this.activeNode.loadData(data);
        return true;
    }

    public saveActiveData(): AnnotationData {
        return this.activeNode ? this.activeNode.saveData() : AnnotationData.dummy();
    }

    public syncProjections(): void {
        this.viewport.sync();
        for (const node of this.nodes) {
            node.syncProjection(this.viewport);
        }
    }

    public getDrawablesLocalAABB(drawables: Drawable[], renderer: Renderer): AABB {
        if (!this.activeNode) return null;
        this.viewport.sync();
        this.activeNode.syncProjection(this.viewport);
        return this.activeNode.getDrawablesLocalAABB(drawables, renderer, this.renderOptions);
    }

    public focusLocalAABB(bounds: AABB, paddingPx: number): boolean {
        if (!bounds) return false;
        const worldBounds = this.activeNode ? this.activeNode.transform.localAABBToWorld(bounds) : bounds;
        return this.focusWorldAABB(worldBounds, paddingPx);
    }

    public focusWorldAABB(bounds: AABB, paddingPx: number): boolean {
        return this.viewport.fitToWorldAABB(bounds, paddingPx);
    }

    public getVisibleLocalAABB(): AABB {
        if (!this.activeNode) return this.viewport.getVisibleWorldAABB();
        return this.activeNode.getVisibleLocalAABB(this.viewport);
    }

    public dispose(): void {
        for (const node of this.nodes) {
            node.dispose();
        }
        this.nodes = [];
        this.activeNode = null;
        this.viewport.updateBounds([]);
    }
}
