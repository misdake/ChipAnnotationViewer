import {Layer} from "./layers/Layer";
import {ChipContent} from "./data/Chip";
import {Renderer} from "./Renderer";
import {BoardViewport} from "./scene/BoardViewport";
import {ChipNode} from "./scene/ChipNode";
import {ChipTransform} from "./scene/ChipTransform";
import {Projection2D} from "./scene/Projection2D";
import {AnnotationData} from "./data/Annotation";
import {Ui} from "./util/Ui";
import "hammerjs";
import {html, render} from "lit-html";
import "./elements/ZoomElement"
import {LayerName} from "./layers/Layers";
import {Editor, UsageType} from "./editors/Editor";
import {EditorName} from "./editors/Editors";
import {Env} from "./Env";
import {AABB} from "./util/AABB";
import {Drawable} from "./drawable/Drawable";

export class Canvas {
    private readonly domElement: HTMLElement;
    private readonly canvasElement: HTMLCanvasElement;
    private readonly overlayCanvasElement: HTMLCanvasElement;
    private readonly context: CanvasRenderingContext2D;
    private readonly overlayContext: CanvasRenderingContext2D;
    private readonly renderer: Renderer;
    private readonly overlayRenderer: Renderer;
    private readonly viewport: BoardViewport;

    private width: number;
    private height: number;
    private sizeDirty: boolean = true;
    private lastDpr: number = window.devicePixelRatio || 1;
    private _isDragging: boolean = false;

    private nodes: ChipNode[] = [];
    private activeNode: ChipNode = null;

    private sceneDirty: boolean = true;
    private overlayDirty: boolean = true;

    public constructor(domElement: HTMLElement, id: string) {
        this.domElement = domElement;

        this.domElement.oncontextmenu = function (ev) {
            return false; //disable context menu
        };

        this.canvasElement = document.createElement("canvas");
        this.canvasElement.id = id;
        this.canvasElement.tabIndex = 0;
        this.domElement.appendChild(this.canvasElement);

        this.overlayCanvasElement = document.createElement("canvas");
        this.overlayCanvasElement.id = `${id}-overlay`;
        this.overlayCanvasElement.setAttribute("aria-hidden", "true");
        this.domElement.appendChild(this.overlayCanvasElement);

        this.context = this.canvasElement.getContext("2d");
        this.overlayContext = this.overlayCanvasElement.getContext("2d");

        this.viewport = new BoardViewport();
        this.viewport.attach(this);
        this.renderer = new Renderer(this, this.canvasElement, this.context);
        this.overlayRenderer = new Renderer(this, this.overlayCanvasElement, this.overlayContext);

        this.updateSize();

        this.env.loadCanvas(this, this.renderer, this.overlayRenderer);

        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(() => {
                this.sizeDirty = true;
                this.requestRender();
            });
            observer.observe(this.canvasElement);
        }
        window.addEventListener('resize', () => {
            this.sizeDirty = true;
            this.requestRender();
        });
    }

    public getViewport(): BoardViewport {
        return this.viewport;
    }
    public getNodes(): readonly ChipNode[] {
        return this.nodes;
    }
    public getActiveNode(): ChipNode {
        return this.activeNode;
    }
    public getActiveProjection(): Projection2D {
        return this.activeNode ? this.activeNode.projection : this.viewport.worldProjection;
    }
    public getElement(): HTMLCanvasElement {
        return this.canvasElement;
    }

    public init(): void {
        let self = this;
        let convertMouseEvent = (event: MouseEvent) => {
            const rect = this.canvasElement.getBoundingClientRect();
            return {
                button: event.button,
                buttons: event.buttons,
                offsetX: (event.clientX - rect.left) * window.devicePixelRatio,
                offsetY: (event.clientY - rect.top) * window.devicePixelRatio,
                movementX: event.movementX * window.devicePixelRatio,
                movementY: event.movementY * window.devicePixelRatio,
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                shiftKey: event.shiftKey,
            }
        };
        let convertWheelEvent = (event: WheelEvent) => {
            const rect = this.canvasElement.getBoundingClientRect();
            return {
                button: event.button,
                buttons: event.buttons,
                offsetX: (event.clientX - rect.left) * window.devicePixelRatio,
                offsetY: (event.clientY - rect.top) * window.devicePixelRatio,
                movementX: event.movementX * window.devicePixelRatio,
                movementY: event.movementY * window.devicePixelRatio,
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                shiftKey: event.shiftKey,
                deltaX: event.deltaX,
                deltaY: event.deltaY,
            }
        };

        this.canvasElement.onclick = event => {
            let e = convertMouseEvent(event);
            this.canvasElement.focus({preventScroll: true});
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.onclick(e)) break;
            }
        };
        this.canvasElement.ondblclick = event => {
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.ondblclick(e)) break;
            }
        };
        this.canvasElement.onwheel = event => {
            let e = convertWheelEvent(event);
            this.canvasElement.focus({preventScroll: true});
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.onwheel(e)) break;
            }
        };
        this.canvasElement.onmousedown = event => {
            let e = convertMouseEvent(event);
            this.canvasElement.focus({preventScroll: true});
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            document.querySelectorAll(".ui-panel").forEach(p => p.classList.add("dragging"));
            self._isDragging = true;
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.onmousedown(e)) break;
            }

            let onDocMouseMove = (docEvent: MouseEvent) => {
                let docE = convertMouseEvent(docEvent);
                let len = self.currentEditors.length;
                for (let i = len - 1; i >= 0; i--) {
                    let editor = self.currentEditors[i];
                    if (editor.mouseListener && editor.mouseListener.onmousemove(docE)) break;
                }
            };
            let onDocMouseUp = (docEvent: MouseEvent) => {
                document.removeEventListener('mousemove', onDocMouseMove);
                document.removeEventListener('mouseup', onDocMouseUp);
                document.querySelectorAll(".ui-panel").forEach(p => p.classList.remove("dragging"));
                self._isDragging = false;
                let docE = convertMouseEvent(docEvent);
                let len = self.currentEditors.length;
                for (let i = len - 1; i >= 0; i--) {
                    let editor = self.currentEditors[i];
                    if (editor.mouseListener && editor.mouseListener.onmouseup(docE)) break;
                }
            };
            document.addEventListener('mousemove', onDocMouseMove);
            document.addEventListener('mouseup', onDocMouseUp);
        };
        this.canvasElement.onmouseup = event => {
            if (self._isDragging) return;
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.onmouseup(e)) break;
            }
        };
        this.canvasElement.onmousemove = event => {
            if (self._isDragging) return;
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.onmousemove(e)) break;
            }
        };
        this.canvasElement.onmouseout = event => {
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.mouseListener && editor.mouseListener.onmouseout(e)) break;
            }
        };

        this.canvasElement.onkeydown = event => {
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.keyboardListener && editor.keyboardListener.onkeydown(event)) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation();
                    break;
                }
            }
        };
        this.canvasElement.onkeyup = event => {
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.keyboardListener && editor.keyboardListener.onkeyup(event)) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation();
                    break;
                }
            }
        };
        this.canvasElement.onkeypress = event => {
            let length = this.currentEditors.length;
            for (let i = length - 1; i >= 0; i--) {
                let editor = this.currentEditors[i];
                if (editor.keyboardListener && editor.keyboardListener.onkeypress(event)) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation();
                    break;
                }
            }
        };

        if (Ui.isMobile()) {
            let hammer = new Hammer(this.canvasElement);
            hammer.get('pan').set({direction: Hammer.DIRECTION_ALL});
            hammer.get('pinch').set({enable: true});
            hammer.get('pinch').recognizeWith(hammer.get('pan'));
            hammer.get('pan').recognizeWith(hammer.get('pinch'));
            hammer.on("pan", (event: HammerInput) => {
                event.deltaX *= window.devicePixelRatio;
                event.deltaY *= window.devicePixelRatio;
                event.preventDefault();
                let length = this.currentEditors.length;
                for (let i = length - 1; i >= 0; i--) {
                    let editor = this.currentEditors[i];
                    if (editor.mouseListener && editor.mouseListener.onpan(event)) break;
                }
            });
            hammer.on("pinchstart pinchmove pinchend pinchcancel", (event: HammerInput) => {
                event.preventDefault();
                let length = this.currentEditors.length;
                for (let i = length - 1; i >= 0; i--) {
                    let editor = this.currentEditors[i];
                    if (editor.mouseListener && editor.mouseListener.onpinch(event)) break;
                }
            });
        }

        render(html`<zoom-element .canvas="${this}" .viewport="${this.viewport}"></zoom-element>`, document.getElementById("cameraPanel"));
    }

    //layers

    private layers: Layer[] = [];

    public addLayer(layer: Layer): void {
        this.layers.push(layer);
    }
    public addLayers(...layers: Layer[]): void {
        this.layers.push(...layers);
    }

    public findLayer(name: LayerName): Layer {
        for (const layer of this.layers) {
            if (layer.name === name) {
                return layer;
            }
        }
        return null;
    }

    //editors

    private editors: Editor[] = [];

    public addEditor(editor: Editor): void {
        this.editors.push(editor);
    }
    public addEditors(...editors: Editor[]): void {
        this.editors.push(...editors);
    }

    public findEditor(name: EditorName): Editor {
        for (const editor of this.editors) {
            if (editor.name === name) {
                return editor;
            }
        }
        return null;
    }


    private renderNext = false;
    private scheduleRender(): void {
        if (this.renderNext) return;
        this.renderNext = true;
        let self = this;
        requestAnimationFrame(function () {
            self.renderNext = false;
            self.render();
        });
    }
    public requestRender(): void {
        this.sceneDirty = true;
        this.overlayDirty = true;
        this.scheduleRender();
    }
    public requestOverlayRender(): void {
        this.overlayDirty = true;
        this.scheduleRender();
    }


    public readonly env: Env = new Env();

    public loadChip(chip: ChipContent): void {
        if (!this.activeNode || this.activeNode.chip.name !== chip.name) {
            for (const oldNode of this.nodes) {
                for (const layer of this.layers) {
                    layer.unloadNode(oldNode);
                }
            }

            const node = new ChipNode(chip);
            this.nodes = [node];
            this.activeNode = node;

            this.ensureSize();
            this.viewport.updateBounds(this.nodes);
            this.viewport.fitAll();

            this.env.setNodes(this.nodes, node);
            for (const layer of this.layers) {
                layer.loadChip(this.env);
            }
            this.requestRender();
        }
    }

    public addChipNode(chip: ChipContent, transform: ChipTransform = new ChipTransform()): ChipNode {
        const node = new ChipNode(chip, transform);
        this.nodes.push(node);
        if (!this.activeNode) this.activeNode = node;
        this.env.setNodes(this.nodes, this.activeNode);
        this.viewport.updateBounds(this.nodes);
        for (const layer of this.layers) {
            layer.loadChip(this.env);
        }
        this.requestRender();
        return node;
    }

    public removeChipNode(node: ChipNode): boolean {
        const index = this.nodes.indexOf(node);
        if (index < 0) return false;
        this.nodes.splice(index, 1);
        for (const layer of this.layers) {
            layer.unloadNode(node);
        }
        if (this.activeNode === node) {
            this.activeNode = this.nodes[0] || null;
        }
        this.env.setNodes(this.nodes, this.activeNode);
        this.viewport.updateBounds(this.nodes);
        this.requestRender();
        return true;
    }

    public setChipTransform(node: ChipNode, x: number, y: number, scale?: number): void {
        node.transform.setPosition(x, y);
        if (scale !== undefined) node.transform.setScale(scale);
        this.viewport.updateBounds(this.nodes);
        this.requestRender();
    }

    public loadData(data: AnnotationData): void {
        if (this.activeNode && this.activeNode.data !== data) {
            this.env.loadData(data);

            for (let layer of this.layers) {
                layer.loadData(this.env);
            }
            this.requestRender();
        }
    }
    public focusData(padding: number = 48): boolean {
        return this.focusDrawables([...(this.env.polylines || []), ...(this.env.texts || [])], padding);
    }
    public getDrawablesAABB(drawables: Drawable[]): AABB {
        if (!this.activeNode) return null;
        this.viewport.sync();
        this.activeNode.syncProjection(this.viewport);
        return this.activeNode.getDrawablesLocalAABB(drawables, this.renderer);
    }
    public focusDrawables(drawables: Drawable[], padding: number = 48): boolean {
        const bounds = this.getDrawablesAABB(drawables);
        return bounds ? this.focusAABB(bounds, padding) : false;
    }
    public focusAABB(bounds: AABB, padding: number = 48): boolean {
        if (!bounds) return false;
        const worldBounds = this.activeNode ? this.activeNode.transform.localAABBToWorld(bounds) : bounds;
        return this.focusWorldAABB(worldBounds, padding);
    }
    public focusWorldAABB(bounds: AABB, padding: number = 48): boolean {
        const focused = this.viewport.fitToWorldAABB(bounds, Renderer.cssPx(padding));
        if (focused) this.requestRender();
        return focused;
    }
    public getVisibleAABB(): AABB {
        if (!this.activeNode) return this.viewport.getVisibleWorldAABB();
        return this.activeNode.getVisibleLocalAABB(this.viewport);
    }
    public getVisibleWorldAABB(): AABB {
        return this.viewport.getVisibleWorldAABB();
    }

    public save(): AnnotationData {
        let data = new AnnotationData();
        for (let layer of this.layers) {
            layer.saveData(data);
        }
        return data;
    }

    private currentEditors: Editor[] = [];
    public enterEditors(...editors: EditorName[]) {
        if (this.currentEditors.length) this.exitEditors();

        let map: { [key: number]: Editor } = {};
        for (let e of this.editors) {
            map[e.name] = e;
        }


        let usages: { [key: number]: string[] } = {};

        for (let editor of editors) {
            let e = map[editor];
            if (e) {
                e.resetRuntimeState();
                e.enter(this.env);
                this.currentEditors.push(e);
                for (let usage of e.usages()) {
                    let array = usages[usage.type] || [];
                    array.push(usage.content);
                    usages[usage.type] = array;
                }
            }
        }

        let html = "";
        let usageCount = 0;
        for (let key = 0; key < UsageType._LAST; key++) {
            let array: string[] = usages[key];
            if (array) {
                for (let content of array) {
                    usageCount++;
                    html += `${usageCount}. ${content}<br>`;
                }
            }
        }
        document.getElementById("hint").innerHTML = html;
        this.requestOverlayRender();
    }
    public exitEditors() {
        for (let e of this.currentEditors) {
            e.exit(this.env);
            e.resetRuntimeState();
        }
        this.currentEditors = [];
        this.requestOverlayRender();
    }


    public getWidth(): number {
        return this.width;
    }

    public getHeight(): number {
        return this.height;
    }

    private ensureSize(): void {
        const dpr = window.devicePixelRatio || 1;
        if (this.sizeDirty || dpr !== this.lastDpr || !this.width || !this.height) {
            this.updateSize();
        }
    }

    private updateSize(): void {
        const dpr = window.devicePixelRatio || 1;
        this.lastDpr = dpr;
        this.sizeDirty = false;
        this.width = Math.max(1, Math.round(this.canvasElement.clientWidth * dpr));
        this.height = Math.max(1, Math.round(this.canvasElement.clientHeight * dpr));
        if (this.canvasElement.width !== this.width) this.canvasElement.width = this.width;
        if (this.canvasElement.height !== this.height) this.canvasElement.height = this.height;
        if (this.overlayCanvasElement.width !== this.width) this.overlayCanvasElement.width = this.width;
        if (this.overlayCanvasElement.height !== this.height) this.overlayCanvasElement.height = this.height;
        this.sceneDirty = true;
        this.overlayDirty = true;
    }

    public render(): void {
        this.ensureSize();

        this.viewport.sync();
        for (const node of this.nodes) {
            node.syncProjection(this.viewport);
        }

        const didScene = this.sceneDirty;
        const didOverlay = this.overlayDirty;

        if (didScene) {
            this.sceneDirty = false;
            this.renderer.clear();
            for (const node of this.nodes) {
                if (!this.viewport.worldProjection.localAABBInScreen(node.getWorldAABB())) continue;
                for (const layer of this.layers) {
                    layer.renderNode(this.renderer, node);
                }
            }
        }

        if (didOverlay) {
            this.overlayDirty = false;
            this.overlayRenderer.clearTransparent();
            for (const editor of this.currentEditors) {
                editor.render(this.env, this.overlayRenderer);
            }
        }

        if (didScene || didOverlay) {
            for (const callback of this.afterRenderList) {
                callback();
            }
        }
    }

    private afterRenderList: (() => void)[] = [];
    public registerAfterRender(callback: () => void) {
        if (callback) this.afterRenderList.push(callback);
    }
}
