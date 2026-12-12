import {customElement, html, LitElement, property} from "lit-element";
import {BoardViewport} from "../scene/BoardViewport";
import {createScaleHelper, SceneScaleHelper} from "../scene/ScaleHelper";
import {Canvas} from "../Canvas";

@customElement('zoom-element')
export class ZoomElement extends LitElement {

    @property()
    canvas: Canvas;
    @property()
    viewport: BoardViewport;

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
        this.connectRender();
    }

    private getScaleHelper(): SceneScaleHelper {
        return createScaleHelper(this.canvas ? this.canvas.getNodes() : []);
    }

    private zoomIn() {
        this.zoomButtonTo(true);
    }
    private zoomOut() {
        this.zoomButtonTo(false);
    }
    private zoomButtonTo(zoomIn: boolean) {
        const helper = this.getScaleHelper();
        const target = helper.getNextButtonScale(this.viewport.getScale(), zoomIn, BoardViewport.ZOOM_STEP);
        this.viewport.setScaleAroundScreenPoint(target, this.canvas.getWidth() / 2, this.canvas.getHeight() / 2);
        this.viewport.sync();
        this.canvas.requestRender();
    }
    private fitToScreen() {
        this.viewport.fitAll();
        this.viewport.sync();
        this.canvas.requestRender();
    }
    private actualSize() {
        const targetScale = this.getScaleHelper().getActualSizeScale();
        if (targetScale === null) return;
        this.viewport.setScaleAroundScreenPoint(targetScale, this.canvas.getWidth() / 2, this.canvas.getHeight() / 2);
        this.viewport.sync();
        this.canvas.requestRender();
    }
    private onSliderInput(event: Event) {
        let value = Number((event.target as HTMLInputElement).value);
        this.viewport.setScaleAroundScreenPoint(this.sliderToScale(value), this.canvas.getWidth() / 2, this.canvas.getHeight() / 2);
        this.viewport.sync();
        this.canvas.requestRender();
    }

    @property()
    private zoomText: string = "\xA0";
    @property()
    private sliderValue: number = 0;
    @property({ type: Boolean })
    private showActualSize: boolean = true;
    @property({ type: Boolean })
    private showPixelScaleText: boolean = true;
    private readonly sliderMin: number = 0;
    private readonly sliderMax: number = 1000;
    private refreshState() {
        const helper = this.getScaleHelper();
        const caps = helper.capabilities;
        if (this.showActualSize !== caps.showActualSize) {
            this.showActualSize = caps.showActualSize;
        }
        if (this.showPixelScaleText !== caps.showPixelScaleText) {
            this.showPixelScaleText = caps.showPixelScaleText;
        }
        const newText = helper.formatScaleLabel(this.viewport.getScale()) || "\xA0";
        const newSliderValue = this.scaleToSlider(this.viewport.getScale());
        if (this.zoomText !== newText) {
            this.zoomText = newText;
        }
        if (this.sliderValue !== newSliderValue) {
            this.sliderValue = newSliderValue;
        }
    }
    private scaleToSlider(scale: number): number {
        const minScale = this.viewport.getScaleMin();
        const maxScale = this.viewport.getScaleMax();
        if (!(minScale > 0) || !(maxScale > minScale) || !(scale > 0)) return this.sliderMin;
        const min = Math.log(minScale);
        const max = Math.log(maxScale);
        const raw = Math.round((Math.log(scale) - min) / (max - min) * this.sliderMax);
        return Math.max(this.sliderMin, Math.min(this.sliderMax, raw));
    }
    private sliderToScale(value: number): number {
        const minScale = this.viewport.getScaleMin();
        const maxScale = this.viewport.getScaleMax();
        if (!(minScale > 0) || !(maxScale > minScale)) return this.viewport.getScale();
        const min = Math.log(minScale);
        const max = Math.log(maxScale);
        const ratio = (value - this.sliderMin) / (this.sliderMax - this.sliderMin);
        return Math.exp(min + (max - min) * ratio);
    }

    render() {
        return html`
            <div class="zoomControls">
                <button class="zoomButton" title="Zoom out" @click=${() => this.zoomOut()}>
                    <img src="res/zoomOut.png" alt="" />
                </button>
                <input
                    class="zoomSlider"
                    type="range"
                    min=${this.sliderMin}
                    max=${this.sliderMax}
                    .value=${String(this.sliderValue)}
                    title=${this.showPixelScaleText ? this.zoomText : "Zoom"}
                    @input=${(event: Event) => this.onSliderInput(event)}
                />
                <button class="zoomButton" title="Zoom in" @click=${() => this.zoomIn()}>
                    <img src="res/zoomIn.png" alt="" />
                </button>
                ${this.showPixelScaleText ? html`<span class="zoomText">${this.zoomText}</span>` : html``}
                <button class="viewButton" title="Fit to screen" @click=${() => this.fitToScreen()}>Fit</button>
                ${this.showActualSize ? html`<button class="viewButton" title="Actual size" @click=${() => this.actualSize()}>100%</button>` : html``}
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }

}
