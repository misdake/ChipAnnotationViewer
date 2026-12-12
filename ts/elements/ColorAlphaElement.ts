import { customElement, html, LitElement, property } from "lit-element";
import { hexToRgb, RGB_PRESETS, rgbToHex } from "../util/Color";

@customElement('coloralpha-element')
export class ColorAlphaElement extends LitElement {

    @property()
    private setRgb: (rgb: number) => void;
    @property()
    private setAlpha: (alpha: number) => void;
    @property()
    private currentRgb: number | undefined = undefined;
    @property()
    private currentAlpha: number | undefined = undefined;
    @property()
    presets: readonly number[] = RGB_PRESETS;
    @property({ type: Boolean })
    showAlpha: boolean = true;
    @property({ type: Number })
    minAlpha: number = 1;
    @property({ type: Number })
    maxAlpha: number = 255;

    private editingColorValue = false;
    private colorValueDraft = "";
    private colorValueInvalid = false;

    private applyRgb(rgb: number): void {
        this.currentRgb = rgb;
        if (this.setRgb) this.setRgb(rgb);
        this.requestUpdate();
    }

    private updateRgb(hex: string): void {
        this.applyRgb(hexToRgb(hex));
    }

    private clampAlpha(alpha: number): number {
        const min = Number.isFinite(this.minAlpha) ? this.minAlpha : 1;
        const max = Number.isFinite(this.maxAlpha) ? this.maxAlpha : 255;
        return Math.max(min, Math.min(max, Math.round(alpha)));
    }

    private applyAlpha(alpha: number): void {
        const clamped = this.clampAlpha(alpha);
        this.currentAlpha = clamped;
        if (this.setAlpha) this.setAlpha(clamped);
        this.requestUpdate();
    }

    private updateAlpha(value: string): void {
        this.applyAlpha(parseInt(value, 10));
    }

    private getColorText(): string {
        if (this.currentRgb === undefined) return "Mixed";
        if (!this.showAlpha) return rgbToHex(this.currentRgb);
        if (this.currentAlpha === undefined) return "Mixed";
        return `${rgbToHex(this.currentRgb)}${(`0${this.currentAlpha.toString(16)}`).slice(-2)}`;
    }

    private editColorValue(): void {
        const currentText = this.getColorText();
        this.colorValueDraft = currentText === "Mixed"
            ? (this.showAlpha ? "#ffffffff" : "#ffffff")
            : currentText;
        this.colorValueInvalid = false;
        this.editingColorValue = true;
        this.requestUpdate();
        this.updateComplete.then(() => {
            const input = this.querySelector(".configColorValueInput") as HTMLInputElement;
            if (input) {
                input.focus();
                input.select();
            }
        });
    }

    private updateColorValueDraft(value: string): void {
        this.colorValueDraft = value;
        const wasInvalid = this.colorValueInvalid;
        this.colorValueInvalid = false;
        if (wasInvalid) this.requestUpdate();
    }

    private applyColorValue(): void {
        const match = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(this.colorValueDraft.trim());
        if (!match) {
            this.colorValueInvalid = true;
            this.requestUpdate();
            return;
        }

        this.applyRgb(hexToRgb(match[1]));
        if (this.showAlpha && match[2]) {
            this.applyAlpha(parseInt(match[2], 16));
        }
        this.editingColorValue = false;
        this.colorValueInvalid = false;
        this.requestUpdate();
    }

    private cancelColorValueEdit(): void {
        this.editingColorValue = false;
        this.colorValueInvalid = false;
        this.requestUpdate();
    }

    private onColorValueKeydown(event: KeyboardEvent): void {
        if (event.key === "Enter") {
            event.stopPropagation();
            this.applyColorValue();
        } else if (event.key === "Escape") {
            event.stopPropagation();
            this.cancelColorValueEdit();
        }
    }

    render() {
        const alpha = this.currentAlpha === undefined ? this.maxAlpha : this.clampAlpha(this.currentAlpha);
        const colorText = this.getColorText();
        const presetList = this.presets && this.presets.length ? this.presets : RGB_PRESETS;
        const currentRgbUnsigned = this.currentRgb === undefined ? undefined : (this.currentRgb >>> 0);

        return html`
            <div class="configColorAlphaContainer">
                <div class="configColorControls">
                    <div class="configColorPresetGrid">
                        ${presetList.map(rgb => {
                            const selected = currentRgbUnsigned !== undefined && currentRgbUnsigned === (rgb >>> 0);
                            return html`
                                <button
                                    type="button"
                                    class="configColorButton ${selected ? "selected" : ""}"
                                    style="background:${rgbToHex(rgb)}"
                                    @click=${() => this.applyRgb(rgb)}
                                    title="${rgbToHex(rgb)}"
                                ></button>
                            `;
                        })}
                    </div>
                    <div class="configCustomColorControls">
                        <div class="configCustomColorRow">
                            <input
                                class="configColorPicker"
                                type="color"
                                .value=${this.currentRgb === undefined ? "#ffffff" : rgbToHex(this.currentRgb)}
                                @input=${(event: Event) => this.updateRgb((event.target as HTMLInputElement).value)}
                                title="Custom color"
                            >
                            <span class="configColorValueWrapper">
                                <span class="configColorValue" @click=${() => this.editColorValue()} title="Click to edit">${colorText}</span>
                                ${this.editingColorValue
                                    ? html`
                                        <input
                                            class="configColorValueInput${this.colorValueInvalid ? " invalid" : ""}"
                                            type="text"
                                            maxlength=${this.showAlpha ? "9" : "7"}
                                            .value=${this.colorValueDraft}
                                            @input=${(event: Event) => this.updateColorValueDraft((event.target as HTMLInputElement).value)}
                                            @blur=${() => this.applyColorValue()}
                                            @keydown=${(event: KeyboardEvent) => this.onColorValueKeydown(event)}
                                            title="${this.colorValueInvalid
                                                ? (this.showAlpha ? "Use #RRGGBB or #RRGGBBAA" : "Use #RRGGBB")
                                                : (this.showAlpha ? "Enter #RRGGBB or #RRGGBBAA" : "Enter #RRGGBB")}"
                                        >
                                    `
                                    : ""}
                            </span>
                        </div>
                        ${this.showAlpha ? html`
                            <div class="configCustomColorRow configAlphaRow">
                                <input
                                    class="configAlphaSlider"
                                    type="range"
                                    min=${String(this.minAlpha)}
                                    max=${String(this.maxAlpha)}
                                    step="1"
                                    .value=${String(alpha)}
                                    @input=${(event: Event) => this.updateAlpha((event.target as HTMLInputElement).value)}
                                    title="Custom alpha"
                                >
                                <span class="configAlphaPercent">${this.currentAlpha === undefined ? "—" : `${Math.round(alpha / 255 * 100)}%`}</span>
                            </div>
                        ` : ""}
                    </div>
                </div>
            </div>
        `;
    }

    createRenderRoot() {
        return this;
    }
}
