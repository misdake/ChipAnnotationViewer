import { css, customElement, html, LitElement, property } from 'lit-element';
import {
    computeAdaptiveStep,
    displayUnitToMm,
    formatCleanNumber,
    formatUnitLabel,
    isIntermediateNumberDraft,
    LengthStepUnit,
    mmToDisplayUnit,
    parsePhysicalLengthInput,
    PhysicalLengthUnit,
    StepModifier,
} from '../util/PhysicalUnit';

const STRICT_FLOAT_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

@customElement('number-input')
export class NumberInputElement extends LitElement {

    @property()
    value: number | null | undefined = null;

    @property()
    placeholder: string = '-';

    @property()
    min: number | undefined;

    @property()
    max: number | undefined;

    @property()
    compact: boolean = false;

    @property()
    inputWidth: number | undefined;

    @property()
    physicalUnit: PhysicalLengthUnit | undefined;

    @property()
    stepUnit: LengthStepUnit = 'px';

    @property()
    sigFigs: number = 4;

    @property()
    emptyFallback: 'min' | 'revert' = 'min';

    @property()
    ariaLabelText: string = '';

    @property({ type: Boolean })
    disabled: boolean = false;

    @property()
    onChange: (value: number) => void;

    private editing = false;
    private draft = '';
    private dirtyDraft = false;
    private valueBeforeEdit: number | null | undefined = null;
    private selectOnNextMouseUp = false;

    private isEmpty(): boolean {
        return this.value === null || this.value === undefined || !Number.isFinite(this.value);
    }

    private activeStepUnit(): LengthStepUnit {
        return this.physicalUnit ?? this.stepUnit ?? 'px';
    }

    private toDisplayNumber(storageValue: number): number {
        return this.physicalUnit ? mmToDisplayUnit(storageValue, this.physicalUnit) : storageValue;
    }

    private toStorageNumber(displayValue: number): number {
        return this.physicalUnit ? displayUnitToMm(displayValue, this.physicalUnit) : displayValue;
    }

    private clampStorage(value: number): number {
        let clamped = value;
        if (this.min !== undefined && Number.isFinite(this.min)) {
            clamped = Math.max(this.min, clamped);
        }
        if (this.max !== undefined && Number.isFinite(this.max)) {
            clamped = Math.min(this.max, clamped);
        }
        return Object.is(clamped, -0) ? 0 : clamped;
    }

    private getFormattedDisplay(storageValue: number | null | undefined = this.value): string {
        if (storageValue === null || storageValue === undefined || !Number.isFinite(storageValue)) {
            return '';
        }
        return formatCleanNumber(this.toDisplayNumber(storageValue), this.sigFigs);
    }

    private buildTitle(): string {
        const unitLabel = formatUnitLabel(this.activeStepUnit());
        const hint = this.physicalUnit
            ? 'Scroll or ↑/↓ to step (Shift ×10, Alt ×0.1); accepts mm / μm'
            : 'Scroll or ↑/↓ to step (Shift ×10, Alt ×0.1)';
        if (this.isEmpty()) return hint;
        const displayNum = this.toDisplayNumber(this.value as number);
        const formatted = formatCleanNumber(displayNum, this.sigFigs);
        const exactStr = formatCleanNumber(displayNum, 10);
        if (exactStr !== formatted) {
            return `Exact: ${exactStr} ${unitLabel}\n${hint}`;
        }
        return `${formatted} ${unitLabel}\n${hint}`;
    }

    private parseDraftToStorage(raw: string): number | null {
        if (this.physicalUnit) {
            const parsed = parsePhysicalLengthInput(raw, this.physicalUnit);
            return parsed ? parsed.valueMm : null;
        }
        const trimmed = raw.trim();
        if (this.stepUnit === 'scale') {
            if (trimmed.endsWith('%')) {
                const body = trimmed.slice(0, -1).trim();
                if (!STRICT_FLOAT_RE.test(body)) return null;
                const num = Number(body);
                return Number.isFinite(num) ? num / 100 : null;
            }
            if (trimmed.endsWith('x') || trimmed.endsWith('X') || trimmed.endsWith('×')) {
                const body = trimmed.slice(0, -1).trim();
                if (!STRICT_FLOAT_RE.test(body)) return null;
                const num = Number(body);
                return Number.isFinite(num) ? num : null;
            }
        }
        if (!STRICT_FLOAT_RE.test(trimmed)) return null;
        const num = Number(trimmed);
        return Number.isFinite(num) ? num : null;
    }

    private emitValue(nextStorage: number) {
        const clamped = this.clampStorage(nextStorage);
        this.value = clamped;
        if (this.onChange) {
            this.onChange(clamped);
        }
    }

    private stepBy(direction: 1 | -1, modifier: StepModifier) {
        const baseStorage = this.isEmpty() ? (this.min ?? 0) : (this.value as number);
        const currentDisplay = this.toDisplayNumber(baseStorage);
        const nextDisplay = computeAdaptiveStep(currentDisplay, this.activeStepUnit(), direction, modifier);
        const nextStorage = this.clampStorage(this.toStorageNumber(nextDisplay));
        this.value = nextStorage;
        this.dirtyDraft = false;
        this.draft = this.getFormattedDisplay(nextStorage);
        const input = this.shadowRoot?.querySelector('input');
        if (input) {
            input.value = this.draft;
        }
        if (this.onChange) {
            this.onChange(nextStorage);
        }
        this.requestUpdate();
    }

    private commitDraft() {
        if (!this.dirtyDraft) return;
        const trimmed = this.draft.trim();
        if (trimmed === '') {
            if (this.emptyFallback === 'min') {
                this.emitValue(this.min ?? 0);
            } else {
                this.revertToBeforeEdit();
            }
            return;
        }
        const parsed = this.parseDraftToStorage(trimmed);
        if (parsed === null) {
            this.revertToBeforeEdit();
            return;
        }
        this.emitValue(parsed);
    }

    private revertToBeforeEdit() {
        const prev = this.valueBeforeEdit;
        if (prev !== null && prev !== undefined && Number.isFinite(prev)) {
            if (this.value !== prev) {
                this.value = prev;
                if (this.onChange) {
                    this.onChange(prev);
                }
            }
        } else {
            this.value = prev;
        }
    }

    private handleFocus(e: FocusEvent) {
        if (this.disabled) return;
        const input = e.target as HTMLInputElement;
        this.editing = true;
        this.valueBeforeEdit = this.value;
        this.dirtyDraft = false;
        this.draft = this.getFormattedDisplay();
        this.selectOnNextMouseUp = true;
        input.value = this.draft;
        input.select();
    }

    private handleMouseUp(e: MouseEvent) {
        if (!this.selectOnNextMouseUp) return;
        this.selectOnNextMouseUp = false;
        e.preventDefault();
    }

    private handleInput(e: Event) {
        if (this.disabled) return;
        const input = e.target as HTMLInputElement;
        this.draft = input.value;
        this.dirtyDraft = true;
        if (isIntermediateNumberDraft(this.draft)) {
            return;
        }
        const parsed = this.parseDraftToStorage(this.draft);
        if (parsed !== null) {
            this.emitValue(parsed);
        }
    }

    private handleBlur() {
        this.commitDraft();
        this.editing = false;
        this.dirtyDraft = false;
        this.selectOnNextMouseUp = false;
        this.draft = this.getFormattedDisplay();
        this.requestUpdate();
    }

    private handleKeyDown(e: KeyboardEvent) {
        if (this.disabled) return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            this.commitDraft();
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            this.commitDraft();
            this.dirtyDraft = false;
            (e.target as HTMLInputElement).blur();
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            this.revertToBeforeEdit();
            this.editing = false;
            this.dirtyDraft = false;
            this.selectOnNextMouseUp = false;
            this.draft = this.getFormattedDisplay();
            const input = e.target as HTMLInputElement;
            input.value = this.draft;
            input.blur();
            this.requestUpdate();
            return;
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1;
            const modifier: StepModifier = e.shiftKey ? 'coarse' : e.altKey ? 'fine' : 'normal';
            this.stepBy(dir, modifier);
            return;
        }
        e.stopPropagation();
    }

    private handleWheel(e: WheelEvent) {
        if (this.disabled || !this.editing || e.deltaY === 0) return;
        e.preventDefault();
        e.stopPropagation();
        const dir: 1 | -1 = e.deltaY < 0 ? 1 : -1;
        const modifier: StepModifier = e.shiftKey ? 'coarse' : e.altKey ? 'fine' : 'normal';
        this.stepBy(dir, modifier);
    }

    protected updated(changedProperties: Map<PropertyKey, unknown>): void {
        if (
            (changedProperties.has('value') || changedProperties.has('physicalUnit'))
            && this.editing
            && !this.dirtyDraft
        ) {
            this.draft = this.getFormattedDisplay();
            const input = this.shadowRoot?.querySelector('input');
            if (input && input.value !== this.draft) {
                input.value = this.draft;
            }
        }
    }

    static override styles = css`
        :host {
            display: inline-flex;
            align-items: center;
            vertical-align: middle;
        }

        input {
            width: 64px;
            padding: 4px 6px;
            border: 1px solid #334155;
            border-radius: 4px;
            box-sizing: border-box;
            background: #1e293b;
            color: #f1f5f9;
            font-family: inherit;
            font-size: 13px;
            font-variant-numeric: tabular-nums;
            text-align: center;
            transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }

        input:focus {
            outline: none;
            border-color: #3b82f6;
            box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2);
        }

        input.compact {
            width: 54px;
            padding: 3px 5px;
            font-size: 12px;
        }

        input.empty::placeholder {
            color: #94a3b8;
        }

        input::placeholder {
            color: #94a3b8;
        }

        input:disabled {
            opacity: 0.45;
            cursor: default;
        }
    `;

    render() {
        const empty = this.isEmpty();
        const displayValue = this.editing ? this.draft : this.getFormattedDisplay();
        const widthStyle = this.inputWidth && this.inputWidth > 0 ? `width: ${this.inputWidth}px;` : '';

        return html`
            <input
                type="text"
                inputmode="decimal"
                autocomplete="off"
                spellcheck="false"
                ?disabled=${this.disabled}
                class="${empty ? 'empty' : ''}${this.compact ? ' compact' : ''}"
                style="${widthStyle}"
                title="${this.buildTitle()}"
                aria-label="${this.ariaLabelText || ''}"
                .value="${displayValue}"
                placeholder="${this.placeholder}"
                @focus="${this.handleFocus}"
                @mouseup="${this.handleMouseUp}"
                @input="${this.handleInput}"
                @blur="${this.handleBlur}"
                @keydown="${this.handleKeyDown}"
                @wheel="${this.handleWheel}"
            >
        `;
    }
}
