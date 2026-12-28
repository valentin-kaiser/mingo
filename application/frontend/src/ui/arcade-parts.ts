import type { I18n } from '../core/i18n';
import { element } from './arcade-shell';

export const REPORT_MS = 1000;

export interface TaskForm {
    form: HTMLFormElement;
    prompt: HTMLElement;
    input: HTMLInputElement;
    feedback: HTMLElement;
}

// createTaskForm builds the task line with an answer field that keeps the focus,
// so a round can be played with the keyboard alone.
export function createTaskForm(i18n: I18n, onAnswer: (text: string) => void): TaskForm {
    const prompt = element('p', 'arcade-prompt', { 'aria-live': 'polite' });
    const form = element('form', 'arcade-form', { autocomplete: 'off' });
    const input = element('input', '', { type: 'text', inputmode: 'text', 'aria-label': i18n.t('rhythm.answer') });
    input.maxLength = 12;
    const submit = element('button', 'btn primary', { type: 'submit' });
    submit.textContent = i18n.t('arcade.answer-submit');
    form.append(input, submit);
    const feedback = element('p', 'game-feedback', { role: 'status' });
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (text === '') return;
        input.value = '';
        onAnswer(text);
        input.focus();
    });
    return { form, prompt, input, feedback };
}

// focusSoon waits until the round is shown, because a hidden field cannot take the focus.
export function focusSoon(input: HTMLElement): void {
    window.setTimeout(() => input.focus(), 0);
}

export function stat(label: string): { box: HTMLElement; value: HTMLElement } {
    const box = element('span', 'arcade-stat');
    const caption = document.createElement('span');
    caption.textContent = `${label}: `;
    const value = document.createElement('strong');
    box.append(caption, value);
    return { box, value };
}
