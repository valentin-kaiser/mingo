// autofocusOnShow puts the cursor into the input whenever its form appears, and
// again after every submit, so a game can be played without the mouse.
export function autofocusOnShow(form: HTMLElement, input: HTMLInputElement): void {
    const focus = (): void => {
        if (!form.hidden) input.focus();
    };
    new MutationObserver(focus).observe(form, { attributes: true, attributeFilter: ['hidden'] });
    form.addEventListener('submit', () => queueMicrotask(focus));
}
