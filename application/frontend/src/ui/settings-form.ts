import { normalizeSettings, type Settings } from '../core/settings';
import type { Operator } from '../problems/exercise';
import { elements } from './dom';

// readSettingsForm returns the settings currently entered in the dialog.
export function readSettingsForm(): Settings {
    const inputs = elements.settings.inputs;
    const operations: Operator[] = [];
    if (inputs.addition.checked) operations.push('+');
    if (inputs.subtraction.checked) operations.push('-');
    if (inputs.multiplication.checked) operations.push('*');
    if (inputs.division.checked) operations.push('/');

    return normalizeSettings({
        operations,
        maxRange: parseInt(inputs.maxRange.value, 10),
        noNegative: inputs.noNegative.checked,
        wholeDivision: inputs.wholeDivision.checked,
        duplicates: inputs.duplicates.checked,
    });
}

// writeSettingsForm shows the given settings in the dialog.
export function writeSettingsForm(settings: Settings): void {
    const inputs = elements.settings.inputs;
    inputs.addition.checked = settings.operations.includes('+');
    inputs.subtraction.checked = settings.operations.includes('-');
    inputs.multiplication.checked = settings.operations.includes('*');
    inputs.division.checked = settings.operations.includes('/');
    inputs.maxRange.value = settings.maxRange.toString();
    inputs.noNegative.checked = settings.noNegative;
    inputs.wholeDivision.checked = settings.wholeDivision;
    inputs.duplicates.checked = settings.duplicates;
    elements.settings.labels.maxRange.textContent = `1–${settings.maxRange}`;
}
