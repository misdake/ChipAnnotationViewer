import {ChipContent} from "./data/Chip";
import {Renderer, RendererBackendPreference, RenderOptions} from "./Renderer";
import {BoardScene, ChipNodeSnapshot, ChipTransformSnapshot} from "./scene/BoardScene";
import {BoardViewport} from "./scene/BoardViewport";
import {ChipNode} from "./scene/ChipNode";
import {ChipTransform, QuarterTurn} from "./scene/ChipTransform";
import {Projection2D} from "./scene/Projection2D";
import {AnnotationCameraRect, AnnotationData} from "./data/Annotation";
import {Ui} from "./util/Ui";
import "hammerjs";
import {Editor, UsageType} from "./editors/Editor";
import {EditorName} from "./editors/Editors";
import {Env} from "./Env";
import {AABB} from "./util/AABB";
import {Drawable} from "./editable/Drawable";
import {Selection} from "./scene/Selection";
import {
    CanvasViewSettings,
    loadCanvasViewSettings,
    normalizeCanvasViewSettings,
    saveCanvasViewSettings,
} from "./render/CanvasViewSettings";

export interface CanvasHooks {
    onDragStateChange?: (dragging: boolean, button: number) => void;
    onUsagesChange?: (usagesHtml: string) => void;
}

export type RequestedRendererBackend = "webgl" | "webgpu" | "canvas";

export class Canvas {
    private readonly domElement: HTMLElement;
    private readonly canvasId: string;
    private canvasElement: HTMLCanvasElement;
    private renderer: Renderer;
    private readonly viewport: BoardViewport;
    private readonly scene: BoardScene;
    private readonly hooks: CanvasHooks;
    private readonly resizeObserver?: ResizeObserver;
    private hammer?: HammerManager;
    private eventsBound: boolean = false;
    private rendererGeneration: number = 0;

    private width: number;
    private height: number;
    private sizeDirty: boolean = true;
    private lastDpr: number = Renderer.dpr();

    private sceneDirty: boolean = true;
    private overlayDirty: boolean = true;
    private viewSettings: CanvasViewSettings = loadCanvasViewSettings();

    public constructor(domElement: HTMLElement, id: string, hooks: CanvasHooks = {}) {
        this.domElement = domElement;
        this.canvasId = id;
        this.hooks = hooks;

        this.domElement.oncontextmenu = function (ev) {
            return false; //disable context menu
        };

        this.canvasElement = document.createElement("canvas");
        this.canvasElement.id = id;
        this.canvasElement.tabIndex = 0;
        this.domElement.appendChild(this.canvasElement);

        this.viewport = new BoardViewport();
        this.viewport.attach(this);
        this.scene = new BoardScene(this.viewport, () => this.requestRender());

        const generation = ++this.rendererGeneration;
        this.renderer = new Renderer(this.canvasElement, () => {
            if (generation !== this.rendererGeneration) return;
            this.recoverWithPixiCanvas("WebGL context lost");
        });
        this.renderer.setViewSettings(this.viewSettings);

        this.updateSize();

        this.env.loadCanvas(this, this.scene, this.renderer);

        const requested = this.resolveRequestedBackend();
        const preference: RendererBackendPreference =
            requested === "canvas" ? ["canvas"] :
            requested === "webgpu" ? ["webgpu", "webgl", "canvas"] :
            ["webgl", "canvas"];
        this.initRenderer(this.renderer, generation, preference);

        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => {
                this.sizeDirty = true;
                this.requestRender();
            });
            this.resizeObserver.observe(this.canvasElement);
        }
        window.addEventListener('resize', () => {
            this.sizeDirty = true;
            this.requestRender();
        });
    }

    private resolveRequestedBackend(): RequestedRendererBackend {
        if (typeof window === "undefined" || !window.location) return "webgl";
        const param = new URLSearchParams(window.location.search).get("renderer");
        if (param === "canvas2d" || param === "canvas") return "canvas";
        if (param === "webgpu") return "webgpu";
        return "webgl";
    }

    private initRenderer(renderer: Renderer, generation: number, preference: RendererBackendPreference): void {
        renderer.init(preference).then(() => {
            if (generation !== this.rendererGeneration || renderer !== this.renderer) {
                return;
            }
            renderer.setViewSettings(this.viewSettings);
            renderer.resize(this.width, this.height);
            this.sceneDirty = true;
            this.overlayDirty = true;
            this.requestRender();
            console.info(`[Canvas] Renderer ready: ${renderer.getBackendName()}`);
        }).catch(err => {
            if (generation !== this.rendererGeneration || renderer !== this.renderer) return;
            const reason = err instanceof Error ? err.message : String(err);
            const isCanvasOnly = Array.isArray(preference) && preference.length === 1 && preference[0] === "canvas";
            if (!isCanvasOnly) {
                this.recoverWithPixiCanvas(reason);
            } else {
                console.error(`[Canvas] Failed to initialize PixiJS renderer (${reason})`);
            }
        });
    }

    private recoverWithPixiCanvas(reason: string): void {
        const generation = ++this.rendererGeneration;
        const prevRenderer = this.renderer;
        const prevCanvas = this.canvasElement;
        if (prevRenderer) {
            prevRenderer.dispose();
        }

        if (this.hammer) {
            this.hammer.destroy();
            this.hammer = undefined;
        }
        if (this.resizeObserver) {
            this.resizeObserver.unobserve(prevCanvas);
        }

        this.clearCanvasElementHandlers(prevCanvas);
        const freshCanvas = document.createElement("canvas");
        freshCanvas.id = this.canvasId;
        freshCanvas.tabIndex = 0;
        freshCanvas.style.cursor = prevCanvas.style.cursor;
        if (prevCanvas.parentNode === this.domElement) {
            this.domElement.replaceChild(freshCanvas, prevCanvas);
        } else {
            this.domElement.appendChild(freshCanvas);
        }
        this.canvasElement = freshCanvas;
        if (this.resizeObserver) {
            this.resizeObserver.observe(this.canvasElement);
        }
        if (this.eventsBound) {
            this.bindCanvasElementEvents();
        }

        const recovered = new Renderer(this.canvasElement);
        recovered.setViewSettings(this.viewSettings);
        this.renderer = recovered;
        this.env.renderer = recovered;
        this.updateSize();
        console.warn(`[Canvas] Reinitializing PixiJS canvas backend (${reason})`);
        this.initRenderer(recovered, generation, ["canvas"]);
    }

    private clearCanvasElementHandlers(el: HTMLCanvasElement): void {
        el.onclick = null;
        el.ondblclick = null;
        el.onwheel = null;
        el.onmousedown = null;
        el.onmousemove = null;
        el.onmouseout = null;
        el.onkeydown = null;
        el.onkeyup = null;
        el.onkeypress = null;
    }

    public getViewport(): BoardViewport {
        return this.viewport;
    }
    public getNodes(): readonly ChipNode[] {
        return this.scene.getNodes();
    }
    public getActiveNode(): ChipNode {
        return this.scene.getActiveNode();
    }
    public setActiveNode(node: ChipNode): void {
        this.scene.setActiveNode(node);
    }
    public getFocusedMaskNode(): ChipNode | null {
        return this.scene.getFocusedMaskNode();
    }
    public getActiveProjection(): Projection2D {
        return this.scene.getActiveProjection();
    }
    public getElement(): HTMLCanvasElement {
        return this.canvasElement;
    }
    public getRenderOptions(): RenderOptions {
        return this.scene.getRenderOptions();
    }
    public setRenderOptions(patch: Partial<RenderOptions>): boolean {
        if (this.scene.setRenderOptions(patch)) {
            this.requestRender();
            return true;
        }
        return false;
    }
    public getViewSettings(): CanvasViewSettings {
        return this.viewSettings;
    }
    public setViewSettings(settings: CanvasViewSettings): void {
        const normalized = normalizeCanvasViewSettings(settings);
        this.viewSettings = normalized;
        if (this.renderer) {
            this.renderer.setViewSettings(normalized);
        }
        this.requestRender();
    }
    public saveViewSettingsAsDefault(): CanvasViewSettings {
        saveCanvasViewSettings(this.viewSettings);
        return this.viewSettings;
    }
    public getSavedDefaultViewSettings(): CanvasViewSettings {
        return loadCanvasViewSettings();
    }

    public init(): void {
        this.eventsBound = true;
        this.bindCanvasElementEvents();
    }

    private stopDocumentDrag?: () => void;

    public interruptDrag(): void {
        if (!this.stopDocumentDrag) return;
        this.stopDocumentDrag();
        const active = this.currentEditors;
        for (const editor of active) {
            if (active !== this.currentEditors) break;
            editor.interruptDrag(this.env);
        }
        this.canvasElement.style.cursor = "";
        this.requestOverlayRender();
    }

    private bindCanvasElementEvents(): void {
        this.interruptDrag();
        let self = this;
        let convertMouseEvent = (event: MouseEvent) => {
            const rect = this.canvasElement.getBoundingClientRect();
            const dpr = Renderer.dpr();
            return {
                button: event.button,
                buttons: event.buttons,
                offsetX: (event.clientX - rect.left) * dpr,
                offsetY: (event.clientY - rect.top) * dpr,
                movementX: event.movementX * dpr,
                movementY: event.movementY * dpr,
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                shiftKey: event.shiftKey,
            }
        };
        let convertWheelEvent = (event: WheelEvent) => {
            const rect = this.canvasElement.getBoundingClientRect();
            const dpr = Renderer.dpr();
            return {
                button: event.button,
                buttons: event.buttons,
                offsetX: (event.clientX - rect.left) * dpr,
                offsetY: (event.clientY - rect.top) * dpr,
                movementX: event.movementX * dpr,
                movementY: event.movementY * dpr,
                ctrlKey: event.ctrlKey,
                altKey: event.altKey,
                shiftKey: event.shiftKey,
                deltaX: event.deltaX,
                deltaY: event.deltaY,
                deltaMode: event.deltaMode,
            }
        };

        this.canvasElement.onclick = event => {
            let e = convertMouseEvent(event);
            this.canvasElement.focus({preventScroll: true});
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.mouseListener && editor.mouseListener.onclick(e)) break;
            }
        };
        this.canvasElement.ondblclick = event => {
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.mouseListener && editor.mouseListener.ondblclick(e)) break;
            }
        };
        this.canvasElement.onwheel = event => {
            let e = convertWheelEvent(event);
            this.canvasElement.focus({preventScroll: true});
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.mouseListener && editor.mouseListener.onwheel(e)) break;
            }
        };
        this.canvasElement.onmousedown = event => {
            let e = convertMouseEvent(event);
            this.canvasElement.focus({preventScroll: true});
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            this.interruptDrag();
            this.hooks.onDragStateChange?.(true, event.button);
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.mouseListener && editor.mouseListener.onmousedown(e)) break;
            }

            const interrupt = () => self.interruptDrag();
            const onDocMouseMove = (docEvent: MouseEvent) => {
                if (!docEvent.buttons) return interrupt();
                let docE = convertMouseEvent(docEvent);
                const editors = self.currentEditors;
                for (let i = editors.length - 1; i >= 0 && editors === self.currentEditors; i--) {
                    const editor = editors[i];
                    if (editor.mouseListener && editor.mouseListener.onmousemove(docE)) break;
                }
            };
            const stop = () => {
                self.stopDocumentDrag = undefined;
                window.removeEventListener('blur', interrupt);
                document.removeEventListener('mousemove', onDocMouseMove);
                document.removeEventListener('mouseup', onDocMouseUp);
                self.hooks.onDragStateChange?.(false, event.button);
            };
            const onDocMouseUp = (docEvent: MouseEvent) => {
                stop();
                let docE = convertMouseEvent(docEvent);
                const editors = self.currentEditors;
                for (let i = editors.length - 1; i >= 0 && editors === self.currentEditors; i--) {
                    const editor = editors[i];
                    if (editor.mouseListener && editor.mouseListener.onmouseup(docE)) break;
                }
            };
            self.stopDocumentDrag = stop;
            window.addEventListener('blur', interrupt);
            document.addEventListener('mousemove', onDocMouseMove);
            document.addEventListener('mouseup', onDocMouseUp);
        };
        // Only the document listener installed by mousedown handles releases.
        this.canvasElement.onmousemove = event => {
            if (self.stopDocumentDrag) return;
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.mouseListener && editor.mouseListener.onmousemove(e)) break;
            }
        };
        this.canvasElement.onmouseout = event => {
            let e = convertMouseEvent(event);
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.mouseListener && editor.mouseListener.onmouseout(e)) break;
            }
        };

        this.canvasElement.onkeydown = event => {
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.keyboardListener && editor.keyboardListener.onkeydown(event)) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation();
                    break;
                }
            }
        };
        this.canvasElement.onkeyup = event => {
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
                if (editor.keyboardListener && editor.keyboardListener.onkeyup(event)) {
                    event.preventDefault();
                    event.stopPropagation();
                    event.stopImmediatePropagation();
                    break;
                }
            }
        };
        this.canvasElement.onkeypress = event => {
            const editors = this.currentEditors;
            for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                const editor = editors[i];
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
            this.hammer = hammer;
            hammer.get('pan').set({direction: Hammer.DIRECTION_ALL});
            hammer.get('pinch').set({enable: true});
            hammer.get('pinch').recognizeWith(hammer.get('pan'));
            hammer.get('pan').recognizeWith(hammer.get('pinch'));
            hammer.on("pan", (event: HammerInput) => {
                const dpr = Renderer.dpr();
                event.deltaX *= dpr;
                event.deltaY *= dpr;
                event.preventDefault();
                const editors = this.currentEditors;
                for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                    const editor = editors[i];
                    if (editor.mouseListener && editor.mouseListener.onpan(event)) break;
                }
            });
            hammer.on("pinchstart pinchmove pinchend pinchcancel", (event: HammerInput) => {
                event.preventDefault();
                const editors = this.currentEditors;
                for (let i = editors.length - 1; i >= 0 && editors === this.currentEditors; i--) {
                    const editor = editors[i];
                    if (editor.mouseListener && editor.mouseListener.onpinch(event)) break;
                }
            });
        }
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
        this.ensureSize();
        if (this.scene.replaceWithChip(chip)) {
            this.requestRender();
        }
    }

    public addChipNode(
        chip: ChipContent,
        transform: ChipTransform = new ChipTransform(),
        index?: number,
        id?: string,
    ): ChipNode {
        const node = this.scene.addChipNode(chip, transform, index, id);
        this.requestRender();
        return node;
    }

    public restoreChipNode(snapshot: ChipNodeSnapshot): ChipNode {
        const node = this.scene.restoreChipNode(snapshot);
        this.requestRender();
        return node;
    }

    public computeNextChipPosition(): { x: number; y: number } {
        return this.scene.computeNextChipPosition();
    }

    public canRemoveChipNode(node: ChipNode): boolean {
        return this.scene.canRemoveChipNode(node);
    }

    public removeChipNode(node: ChipNode): boolean {
        if (!this.scene.removeChipNode(node)) return false;
        this.requestRender();
        return true;
    }

    public reorderChipNode(node: ChipNode, targetIndex: number): boolean {
        if (!this.scene.reorderChipNode(node, targetIndex)) return false;
        this.requestRender();
        return true;
    }

    public setChipOrder(ids: readonly string[]): boolean {
        if (!this.scene.setChipOrder(ids)) return false;
        this.requestRender();
        return true;
    }

    public findNodeById(id: string): ChipNode {
        return this.scene.findNodeById(id);
    }

    public setChipTransform(node: ChipNode, x: number, y: number, scale?: number, rotation?: number, flipX?: boolean): void {
        this.scene.setChipTransform(node, x, y, scale, rotation, flipX);
        this.requestRender();
    }

    public rotateChipNode(node: ChipNode, deltaQuarterTurns: number): boolean {
        if (this.scene.rotateChipNode(node, deltaQuarterTurns)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public flipChipNode(node: ChipNode, axis: "x" | "y"): boolean {
        if (this.scene.flipChipNode(node, axis)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public resetChipOrientation(node: ChipNode): boolean {
        if (this.scene.resetChipOrientation(node)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public setChipRotation(node: ChipNode, targetRotation: QuarterTurn): boolean {
        if (this.scene.setChipRotation(node, targetRotation)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public applyChipTransformSnapshot(node: ChipNode, snapshot: ChipTransformSnapshot): boolean {
        if (this.scene.applyChipTransformSnapshot(node, snapshot)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public rotateActiveChip(deltaQuarterTurns: number): boolean {
        if (this.scene.rotateActiveChip(deltaQuarterTurns)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public setChipPosition(node: ChipNode, x: number, y: number, updateViewportBounds: boolean = true): boolean {
        if (this.scene.setChipPosition(node, x, y, updateViewportBounds)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public moveChipNode(node: ChipNode, dx: number, dy: number, updateViewportBounds: boolean = true): boolean {
        if (this.scene.moveChipNode(node, dx, dy, updateViewportBounds)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public resetChipPosition(node: ChipNode): boolean {
        if (this.scene.resetChipPosition(node)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public setChipScale(node: ChipNode, scale: number): boolean {
        if (this.scene.setChipScale(node, scale)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public resetChipScale(node: ChipNode): boolean {
        if (this.scene.resetChipScale(node)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public setChipFixed(node: ChipNode, fixed: boolean): boolean {
        if (this.scene.setChipFixed(node, fixed)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public canSetChipListed(node: ChipNode, listed: boolean): boolean {
        return this.scene.canSetChipListed(node, listed);
    }

    public setChipListed(node: ChipNode, listed: boolean): boolean {
        if (this.scene.setChipListed(node, listed)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public finishChipDrag(): void {
        this.scene.finishChipDrag();
        this.requestRender();
    }

    public getCameraRect(): AnnotationCameraRect | null {
        return this.scene.getCameraRect();
    }

    public setCameraRect(rect: AnnotationCameraRect | null): boolean {
        if (this.scene.setCameraRect(rect)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public focusCamera(): boolean {
        if (this.scene.focusCamera()) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public getExportRect(): AnnotationCameraRect | null {
        return this.scene.getExportRect();
    }

    public setExportRect(rect: AnnotationCameraRect | null): boolean {
        if (this.scene.setExportRect(rect)) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public focusExportRect(): boolean {
        if (this.scene.focusExportRect()) {
            this.requestRender();
            return true;
        }
        return false;
    }

    public fitAll(): void {
        this.scene.fitAll();
        this.requestRender();
    }

    public loadData(
        data: AnnotationData,
        chipContents?: ReadonlyMap<string, ChipContent>,
        preferredChipName?: string,
        forceReload: boolean = false,
    ): void {
        if (this.scene.loadActiveData(data, chipContents, preferredChipName, forceReload)) {
            this.requestRender();
        }
    }
    public focusData(padding: number = 48): boolean {
        return this.focusDrawables([...(this.env.polylines || []), ...(this.env.texts || [])], padding);
    }
    public getDrawablesAABB(drawables: Drawable[]): AABB {
        return this.scene.getDrawablesWorldAABB(drawables, this.renderer);
    }
    public getExportContentWorldAABB(): AABB | null {
        return this.scene.getExportContentWorldAABB(this.renderer);
    }
    public focusDrawables(drawables: Drawable[], padding: number = 48): boolean {
        const bounds = this.getDrawablesAABB(drawables);
        return bounds ? this.focusAABB(bounds, padding) : false;
    }
    public focusAABB(bounds: AABB, padding: number = 48): boolean {
        return this.focusWorldAABB(bounds, padding);
    }
    public focusWorldAABB(bounds: AABB, padding: number = 48): boolean {
        const focused = this.scene.focusWorldAABB(bounds, Renderer.cssPx(padding));
        if (focused) this.requestRender();
        return focused;
    }
    public getVisibleAABB(): AABB {
        return this.getVisibleWorldAABB();
    }
    public getVisibleWorldAABB(): AABB {
        return this.scene.getVisibleWorldAABB();
    }

    public save(): AnnotationData {
        return this.scene.saveActiveData(Selection.pendingCreation());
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
        this.hooks.onUsagesChange?.(html);
        this.requestOverlayRender();
    }
    public exitEditors() {
        // A release from the old tool must never reach the next one.
        this.stopDocumentDrag?.();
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
        const dpr = Renderer.dpr();
        if (this.sizeDirty || dpr !== this.lastDpr || !this.width || !this.height) {
            this.updateSize();
        }
    }

    private updateSize(): void {
        const dpr = Renderer.dpr();
        this.lastDpr = dpr;
        this.sizeDirty = false;
        this.width = Math.max(1, Math.round(this.canvasElement.clientWidth * dpr));
        this.height = Math.max(1, Math.round(this.canvasElement.clientHeight * dpr));
        if (this.canvasElement.width !== this.width) this.canvasElement.width = this.width;
        if (this.canvasElement.height !== this.height) this.canvasElement.height = this.height;
        if (this.renderer) this.renderer.resize(this.width, this.height);
        this.sceneDirty = true;
        this.overlayDirty = true;
    }

    public render(): void {
        this.ensureSize();

        this.scene.syncProjections(this.sceneDirty);

        if (!this.renderer.isReady()) return;

        const didScene = this.sceneDirty;
        const didOverlay = this.overlayDirty;

        if (didScene) {
            this.sceneDirty = false;
            this.renderer.renderScene(
                this.scene.getNodes(),
                this.scene.polylines,
                this.scene.texts,
                this.viewport.worldProjection,
                this.scene.getRenderOptions(),
            );
        }

        if (didOverlay) {
            this.overlayDirty = false;
            this.renderer.beginOverlay();
            for (const editor of this.currentEditors) {
                editor.render(this.env, this.renderer);
            }
        }

        if (didScene || didOverlay) {
            this.renderer.present();
            for (const callback of this.afterRenderList) {
                callback();
            }
        }
    }

    private readonly afterRenderList = new Set<() => void>();
    public registerAfterRender(callback: () => void): () => void {
        this.afterRenderList.add(callback);
        return () => this.afterRenderList.delete(callback);
    }
}
