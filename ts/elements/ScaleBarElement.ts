import { customElement, html, LitElement, property } from 'lit-element';
import { Canvas } from '../Canvas';
import { Renderer } from '../Renderer';
import { BoardViewport } from '../scene/BoardViewport';
import { createScaleHelper } from '../scene/ScaleHelper';
import { computeScaleBar } from '../render/CanvasViewSettings';

@customElement('scale-bar-element')
export class ScaleBarElement extends LitElement {
    @property()
    canvas: Canvas;
    @property()
    viewport: BoardViewport;

    @property({ type: Boolean })
    private visible: boolean = false;
    @property()
    private label: string = '';
    @property({ type: Number })
    private barWidthPx: number = 0;

    private unsubscribeRender: () => void = null;

    private connectRender(): void {
        if (this.canvas && !this.unsubscribeRender) {
            this.unsubscribeRender = this.canvas.registerAfterRender(() => this.refreshState());
        }
    }

    connectedCallback(): void {
        super.connectedCallback();
        this.connectRender();
    }

    disconnectedCallback(): void {
        this.unsubscribeRender?.();
        this.unsubscribeRender = null;
        super.disconnectedCallback();
    }

    protected firstUpdated(_changedProperties: Map<PropertyKey, unknown>): void {
        super.firstUpdated(_changedProperties);
        if (this.canvas) {
            this.connectRender();
            this.refreshState();
        }
    }

    public refreshState(): void {
        if (!this.canvas || !this.viewport) return;
        const settings = this.canvas.getViewSettings();
        const nodes = this.canvas.getNodes();
        if (!settings.scaleBar.enabled || nodes.length === 0 || !createScaleHelper(nodes).hasPhysicalScale()) {
            if (this.visible) {
                this.visible = false;
                this.label = '';
                this.barWidthPx = 0;
            }
            return;
        }

        const metrics = computeScaleBar(this.viewport.getScale(), Renderer.dpr(), 128);
        if (!metrics) {
            if (this.visible) {
                this.visible = false;
                this.label = '';
                this.barWidthPx = 0;
            }
            return;
        }

        const nextWidth = Math.max(12, Math.round(metrics.widthCssPx));
        if (!this.visible) this.visible = true;
        const label = nodes.some(node => Math.abs(node.transform.scale - 1) > 1e-6)
            ? metrics.label + ' (1×)' : metrics.label;
        if (this.label !== label) this.label = label;
        if (this.barWidthPx !== nextWidth) this.barWidthPx = nextWidth;
    }

    render() {
        if (!this.visible) return html``;
        return html`
            <div class="scaleBarBox" aria-label="Physical scale bar: ${this.label}">
                <div class="scaleBarLabel">${this.label}</div>
                <div class="scaleBarGraphic" style="width: ${this.barWidthPx}px">
                    <span class="scaleBarTick left"></span>
                    <span class="scaleBarRule"></span>
                    <span class="scaleBarTick right"></span>
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
