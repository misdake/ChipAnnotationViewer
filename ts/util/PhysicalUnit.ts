export type PhysicalLengthUnit = 'mm' | 'um';
export type LengthStepUnit = 'px' | 'scale' | PhysicalLengthUnit;
export type StepModifier = 'normal' | 'coarse' | 'fine';

export const PHYSICAL_UNIT_STORAGE_KEY = 'chipannotation-length-unit-v1';

type UnitListener = (unit: PhysicalLengthUnit) => void;

const unitListeners = new Set<UnitListener>();
let cachedUnit: PhysicalLengthUnit | null = null;

function readUnitFromStorage(): PhysicalLengthUnit {
    try {
        if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(PHYSICAL_UNIT_STORAGE_KEY);
            if (raw === 'mm' || raw === 'um') return raw;
        }
    } catch {
        // Ignore storage errors in restricted contexts or Node tests.
    }
    return 'mm';
}

export function loadPreferredLengthUnit(): PhysicalLengthUnit {
    if (cachedUnit === null) {
        cachedUnit = readUnitFromStorage();
    }
    return cachedUnit;
}

export function savePreferredLengthUnit(unit: PhysicalLengthUnit): void {
    const normalized: PhysicalLengthUnit = unit === 'um' ? 'um' : 'mm';
    const changed = cachedUnit !== normalized;
    cachedUnit = normalized;
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(PHYSICAL_UNIT_STORAGE_KEY, normalized);
        }
    } catch {
        // Ignore storage errors.
    }
    if (changed) {
        for (const listener of unitListeners) {
            listener(normalized);
        }
    }
}

export function subscribeLengthUnit(listener: UnitListener): () => void {
    unitListeners.add(listener);
    return () => {
        unitListeners.delete(listener);
    };
}

export function mmToDisplayUnit(mm: number, unit: PhysicalLengthUnit): number {
    return unit === 'um' ? mm * 1000 : mm;
}

export function displayUnitToMm(value: number, unit: PhysicalLengthUnit): number {
    return unit === 'um' ? value / 1000 : value;
}

export function formatUnitLabel(unit: LengthStepUnit): string {
    if (unit === 'um') return 'μm';
    if (unit === 'scale') return '×';
    return unit;
}

export function roundSignificant(value: number, sigFigs: number = 4): number {
    if (!Number.isFinite(value) || value === 0) return 0;
    return Number(value.toPrecision(Math.max(1, Math.round(sigFigs))));
}

export function formatCleanNumber(value: number, sigFigs: number = 4): string {
    if (!Number.isFinite(value)) return '';
    const rounded = roundSignificant(value, sigFigs);
    if (rounded === 0) return '0';
    const abs = Math.abs(rounded);
    if (abs >= 1e-7 && abs < 1e9) {
        const expMatch = rounded.toExponential().match(/^(-?\d+(?:\.\d+)?)e([+-]?\d+)$/i);
        if (expMatch) {
            const mantissaStr = expMatch[1].replace('-', '');
            const exp = parseInt(expMatch[2], 10);
            const dotIndex = mantissaStr.indexOf('.');
            const digits = dotIndex >= 0 ? mantissaStr.replace('.', '') : mantissaStr;
            const fracLen = dotIndex >= 0 ? mantissaStr.length - dotIndex - 1 : 0;
            const decimalPos = digits.length - fracLen + exp;
            const sign = rounded < 0 ? '-' : '';
            let fixed: string;
            if (decimalPos <= 0) {
                fixed = `${sign}0.${'0'.repeat(-decimalPos)}${digits}`;
            } else if (decimalPos >= digits.length) {
                fixed = `${sign}${digits}${'0'.repeat(decimalPos - digits.length)}`;
            } else {
                fixed = `${sign}${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
            }
            if (fixed.includes('.')) {
                fixed = fixed.replace(/\.?0+$/, '');
            }
            return fixed;
        }
    }
    return String(rounded);
}

export function isIntermediateNumberDraft(raw: string): boolean {
    const trimmed = raw.trim();
    return trimmed === '' || trimmed === '-' || trimmed === '+' || trimmed === '.' || trimmed === '-.' || trimmed === '+.' || /[+-]?\d+\.$/.test(trimmed);
}

const PHYSICAL_INPUT_RE = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(mm|um|μm|µm|nm)?$/i;

export function parsePhysicalLengthInput(
    raw: string,
    fallbackUnit: PhysicalLengthUnit,
): { valueMm: number; explicitUnit: PhysicalLengthUnit | 'nm' | null } | null {
    const trimmed = raw.trim();
    const match = PHYSICAL_INPUT_RE.exec(trimmed);
    if (!match) return null;
    const num = Number(match[1]);
    if (!Number.isFinite(num)) return null;

    const rawSuffix = match[2] ? match[2].toLowerCase() : '';
    let explicitUnit: PhysicalLengthUnit | 'nm' | null = null;
    let valueMm: number;
    if (rawSuffix === 'mm') {
        explicitUnit = 'mm';
        valueMm = num;
    } else if (rawSuffix === 'um' || rawSuffix === 'μm' || rawSuffix === 'µm') {
        explicitUnit = 'um';
        valueMm = num / 1000;
    } else if (rawSuffix === 'nm') {
        explicitUnit = 'nm';
        valueMm = num / 1e6;
    } else {
        valueMm = displayUnitToMm(num, fallbackUnit);
    }

    if (!Number.isFinite(valueMm)) return null;
    return { valueMm, explicitUnit };
}

function stepDecimals(step: number): number {
    const str = String(step);
    const eIdx = str.indexOf('e-');
    if (eIdx >= 0) return parseInt(str.slice(eIdx + 2), 10);
    const dotIdx = str.indexOf('.');
    return dotIdx >= 0 ? str.length - dotIdx - 1 : 0;
}

export function computeAdaptiveStep(
    currentDisplayValue: number,
    unit: LengthStepUnit,
    direction: 1 | -1,
    modifier: StepModifier = 'normal',
): number {
    const safeCurrent = Number.isFinite(currentDisplayValue) ? currentDisplayValue : 0;
    const eff = Math.max(0, direction < 0 ? safeCurrent - 1e-12 : safeCurrent);

    let step: number;
    if (unit === 'scale') {
        step = modifier === 'coarse' ? 0.1 : modifier === 'fine' ? 0.001 : 0.01;
    } else if (unit === 'px') {
        step = modifier === 'coarse' ? 10 : modifier === 'fine' ? 0.5 : 1;
    } else if (unit === 'mm') {
        let base: number;
        if (eff < 0.1) base = 0.01;
        else if (eff < 1) base = 0.1;
        else if (eff < 10) base = 0.5;
        else base = 1;
        step = modifier === 'coarse' ? base * 10 : modifier === 'fine' ? base * 0.1 : base;
    } else {
        let base: number;
        if (eff < 10) base = 1;
        else if (eff < 100) base = 10;
        else if (eff < 1000) base = 50;
        else base = 100;
        step = modifier === 'coarse' ? base * 10 : modifier === 'fine' ? Math.max(0.1, base * 0.1) : base;
    }

    const rawNext = safeCurrent + direction * step;
    const decimals = Math.min(8, Math.max(stepDecimals(step), stepDecimals(roundSignificant(safeCurrent, 6))));
    const fixed = Number(rawNext.toFixed(decimals));
    return Object.is(fixed, -0) ? 0 : fixed;
}

export function coercePhysicalSize(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return Math.max(0, value);
    }
    if (value && typeof value === 'object') {
        const raw = (value as { onCanvas?: unknown }).onCanvas;
        if (typeof raw === 'number' && Number.isFinite(raw)) {
            return Math.max(0, raw);
        }
    }
    return 0;
}
