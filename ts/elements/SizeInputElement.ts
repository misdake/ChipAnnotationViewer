import { css, customElement, html, LitElement, property } from "lit-element";
import {
    formatUnitLabel,
    loadPreferredLengthUnit,
    PhysicalLengthUnit,
    savePreferredLengthUnit,
    subscribeLengthUnit,
} from "../util/PhysicalUnit";
import "./NumberInputElement";

@customElement("size-input")
export class SizeInputElement extends LitElement {
    @property()
    value: number | undefined;

    @property()
    label: string = "";

    @property()
    mode: 'physical' | 'px' = 'physical';

    @property()
    onChange: (value: number) => void;

    private unit: PhysicalLengthUnit = loadPreferredLengthUnit();
    private unsubscribeUnit: (() => void) | null = null;

    override connectedCallback(): void {
        super.connectedCallback();
        this.unit = loadPreferredLengthUnit();
        this.unsubscribeUnit = subscribeLengthUnit(unit => {
            if (this.unit !== unit) {
                this.unit = unit;
                this.requestUpdate();
            }
        });
    }

    override disconnectedCallback(): void {
        if (this.unsubscribeUnit) {
            this.unsubscribeUnit();
            this.unsubscribeUnit = null;
        }
        super.disconnectedCallback();
    }

    private toggleUnit = () => {
        const next: PhysicalLengthUnit = this.unit === 'mm' ? 'um' : 'mm';
        savePreferredLengthUnit(next);
        this.unit = next;
        this.requestUpdate();
    };

    static override styles = css`
        :host {
            display: block;
        }

        .sizeRow {
            display: flex;
            align-items: center;
            flex-wrap: nowrap;
            gap: 6px;
            margin: 6px 0 0 0;
        }

        label {
            color: #94a3b8;
            font-size: 11.5px;
            white-space: nowrap;
        }

        .unitToggleButton {
            padding: 2px 6px;
            border: 1px solid #334155;
            border-radius: 4px;
            background: #1e293b;
            color: #cbd5e1;
            font-family: inherit;
            font-size: 11px;
            line-height: 1.2;
            white-space: nowrap;
            cursor: pointer;
            transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
        }

        .unitToggleButton:hover {
            border-color: #60a5fa;
            background: #273549;
            color: #f8fafc;
        }

        .unitToggleButton:focus {
            outline: none;
            border-color: #3b82f6;
        }
    `;

    render() {
        if (this.mode === 'px') {
            const ariaLabel = this.label ? `${this.label} in pixels` : 'Size in pixels';
            return html`
                <div class="sizeRow">
                    ${this.label ? html`<label>${this.label}</label>` : html``}
                    <number-input
                        .value=${this.value}
                        .min=${0}
                        .stepUnit=${'px'}
                        .compact=${true}
                        .inputWidth=${64}
                        .emptyFallback=${'min'}
                        .ariaLabelText=${ariaLabel}
                        .onChange=${(value: number) => this.onChange?.(value)}
                    ></number-input>
                    <label>px</label>
                </div>
            `;
        }
        const unitLabel = formatUnitLabel(this.unit);
        const ariaLabel = this.label ? `${this.label} in ${unitLabel}` : `Size in ${unitLabel}`;
        return html`
            <div class="sizeRow">
                ${this.label ? html`<label>${this.label}</label>` : html``}
                <number-input
                    .value=${this.value}
                    .min=${0}
                    .physicalUnit=${this.unit}
                    .compact=${true}
                    .inputWidth=${76}
                    .emptyFallback=${'min'}
                    .ariaLabelText=${ariaLabel}
                    .onChange=${(value: number) => this.onChange?.(value)}
                ></number-input>
                <button
                    class="unitToggleButton"
                    type="button"
                    title="Click to switch mm / μm (or type e.g. 50um / 0.5mm directly)"
                    aria-label="Toggle size unit between mm and μm"
                    @click=${this.toggleUnit}
                >${unitLabel}</button>
            </div>
        `;
    }
}
