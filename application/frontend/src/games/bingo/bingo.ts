import type { I18n } from "../../core/i18n";
import { randomSeed, createRng, type Rng } from "../../core/rng";
import { createDefaultSettings, type Settings } from "../../core/settings";
import type { Storage } from "../../core/storage";
import type { Exercise } from "../../problems/exercise";
import { elements, showExercise, showPlaceholder } from "../../ui/dom";
import { readSettingsForm, writeSettingsForm } from "../../ui/settings-form";
import { Round } from "./round";
import { generateSheet, type GridSize } from "./sheet";

var instance: Mingo | null = null;

// Boot returns the Mingo singleton instance.
export interface BingoDeps {
    i18n: I18n;
    storage: Storage;
    celebration: { play(): void };
}

export function Boot(deps: BingoDeps): Mingo {
    return instance ?? (instance = new Mingo(deps));
}

class Mingo {
    current: Round | null = null;
    rounds: Round[] = [];
    settings: Settings = createDefaultSettings();
    rng: Rng = createRng(randomSeed());

    i18n: I18n;
    storage: Storage;
    celebration: { play(): void };

    constructor(deps: BingoDeps) {
        this.i18n = deps.i18n;
        this.storage = deps.storage;
        this.celebration = deps.celebration;
        this.setup();
    }

    setup() {
        this.load();
        this.updateBingoButton();
        this.updateProgress();
        if (this.current) {
            this.current.bingo ? this.bingo() : this.showLast();
            this.list();
        }

        elements.next.addEventListener('click', () => this.next());
        elements.new.addEventListener('click', () => this.new());
        elements.continue.addEventListener('click', () => this.continue());
        elements.bingo.addEventListener('click', () => this.bingo());
        elements.reset.addEventListener('click', () => this.reset());
        elements.rounds.open.addEventListener('click', () => this.history());
        elements.rounds.close.addEventListener('click', () => elements.rounds.dialog.close());
        elements.sheet.open.addEventListener('click', () => this.openSheet());
        elements.sheet.close.addEventListener('click', () => elements.sheet.dialog.close());
        elements.sheet.gridSize.addEventListener('change', () => this.refreshSheetPreview());
        elements.sheet.regenerate.addEventListener('click', () => this.refreshSheetPreview());
        elements.sheet.print.addEventListener('click', () => this.printSheet());
        elements.sheet.showLogo.addEventListener('change', () => this.refreshSheetPreview());
        elements.sheet.showInstructions.addEventListener('change', () => this.refreshSheetPreview());
        elements.sheet.copies.addEventListener('change', () => this.refreshSheetPreview());
        elements.settings.open.addEventListener('click', () => {
            writeSettingsForm(this.settings);
            elements.settings.dialog.showModal();
        });
        elements.settings.close.addEventListener('click', () => elements.settings.dialog.close());
        elements.settings.save.addEventListener('click', () => {
            if (!confirm(this.i18n.t('settings.confirm-save'))) return;
            this.settings = readSettingsForm();
            this.storage.saveSettings(this.settings);
            this.current = Round.create(this.settings, this.rng);
            this.updateBingoButton();
            this.updateProgress();
            showPlaceholder();
            this.list();
            this.save();
            elements.settings.dialog.close();
        });

        elements.settings.inputs.maxRange.addEventListener('input', (e: Event) => {
            const target = e.currentTarget as HTMLInputElement;
            elements.settings.labels.maxRange.textContent = `1–${target.value}`;
        });

        window.addEventListener('keydown', (e: KeyboardEvent) => {
            // The game screen has its own buttons; Space and Enter must reach them.
            if (elements.stage.hidden) return;
            if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                this.next();
            }
        });
    }

    // Load state from localStorage.
    load() {
        this.settings = this.storage.loadSettings();
        this.current = this.storage.loadCurrentRound() ?? Round.create(this.settings, this.rng);
        this.rounds = this.storage.loadRounds();
        writeSettingsForm(this.settings);
    }

    // Save state to localStorage.
    save() {
        this.storage.saveCurrentRound(this.current);
        this.storage.saveRounds(this.rounds);
        this.storage.saveSettings(this.settings);
    }

    // Show the latest exercise of the current round.
    showLast() {
        showExercise(this.current?.last() ?? null);
        elements.note.textContent = this.i18n.t('note.hint');
    }

    // Generate and show the next exercise.
    next() {
        let exercise = this.current?.new();
        if (!exercise) {
            elements.note.textContent = this.i18n.t('note.deck-empty');
            elements.board.hidden = true;
            elements.bingo.hidden = false;
            elements.next.hidden = true;
            elements.new.hidden = false;
            elements.continue.hidden = true;
            this.updateBingoButton();
            this.updateProgress();
            this.save();
            return;
        }
        this.showLast();
        this.list();
        this.updateBingoButton();
        this.updateProgress();
        this.save();
    }

    // List all exercises, optionally showing results.
    list(results: boolean = false) {
        if (!this.current) return;
        if (!this.current.length()) {
            elements.list.hidden = true;
            elements.note.textContent = this.i18n.t('note.empty');
            return;
        }

        elements.list.hidden = false;
        const rows = this.current.list().map((e: Exercise, i: number) =>
            `<tr>
            <td class="col-index">${i + 1}</td>
            <td>${e.expression}</td>
            <td class="col-equals">=</td>
            <td><strong>${results ? e.answer : '✱'}</strong></td>
            </tr>`
        ).slice().reverse().join('');

        elements.list.innerHTML = `<table><tbody>${rows}</tbody></table>`;
    }

    // Mark the round as complete, show all results, and celebrate.
    bingo() {
        if (!this.current) return;
        this.current.bingo = true;
        this.list(true);
        elements.note.textContent = this.i18n.t('note.bingo');
        elements.board.hidden = true;
        elements.bingo.hidden = true;
        elements.next.hidden = true;
        elements.new.hidden = false;
        elements.continue.hidden = false;
        this.celebration.play();
        this.save();
    }

    // Bingo not yet achieved; continue the current round.
    continue() {
        if (!this.current) return;
        this.current.bingo = false;
        this.showLast();
        elements.board.hidden = false;
        elements.bingo.hidden = false;
        elements.next.hidden = false;
        elements.new.hidden = true;
        elements.continue.hidden = true;
        this.updateBingoButton();
        this.updateProgress();
        this.list();
        this.save();
    }

    // Enable or disable the Bingo button based on current round state.
    updateBingoButton() {
        elements.bingo.disabled = !(this.current && this.current.length() >= 4);
    }

    updateProgress() {
        if (!this.current) return;
        elements.progress.hidden = !this.current.remaining();
        elements.progress.textContent = `${this.current.length()} / ${this.current.length() + this.current.remaining()}`;
    }

    // Start a new round, saving the current one if it exists.
    new() {
        if (!this.current) return null;
        this.rounds.push(this.current);
        this.current = Round.create(this.settings, this.rng);
        elements.note.textContent = this.i18n.t('note.hint');
        elements.board.hidden = false;
        elements.bingo.hidden = false;
        elements.next.hidden = false;
        elements.new.hidden = true;
        elements.continue.hidden = true;
        showPlaceholder();
        this.updateProgress();
        this.updateBingoButton();
        this.list();
        this.save();
    }

    // Reset the entire application state, clearing localStorage and reloading the page.
    reset() {
        if (!confirm(this.i18n.t('confirm.reset'))) return;
        this.settings = createDefaultSettings();
        this.current = Round.create(this.settings, this.rng);
        this.rounds = [];
        writeSettingsForm(this.settings);
        this.list();
        this.storage.saveCurrentRound(this.current);
        this.storage.saveRounds(this.rounds);
        this.storage.saveSettings(this.settings);
        location.reload();
    }

    openSheet() {
        this.refreshSheetPreview();
        elements.sheet.dialog.showModal();
    }

    // Builds the HTML for a single bingo sheet document (header + instructions + grid).
    // Returns null if the answer pool is too small.
    private buildSheetHtml(gridSize: GridSize): string | null {
        const result = generateSheet(gridSize, this.settings, this.rng);
        if (!result.ok) return null;

        const t = this.i18n.t;
        const showLogo = elements.sheet.showLogo.checked;
        const showInstructions = elements.sheet.showInstructions.checked;

        const headerHtml = showLogo
            ? `<div class="sheet-doc-header">
                <div class="sheet-doc-logo">M</div>
                <div>
                    <p class="sheet-doc-title">${t('sheet.doc-title')}</p>
                    <p class="sheet-doc-subtitle">${t('sheet.doc-subtitle')}</p>
                </div>
               </div>`
            : '';

        const instructionsHtml = showInstructions
            ? `<ol class="sheet-instructions">
                <li>${t('sheet.instruction-1')}</li>
                <li>${t('sheet.instruction-2')}</li>
                <li>${t('sheet.instruction-3')} <strong>${t('sheet.instruction-3-call')}</strong></li>
               </ol>`
            : '';

        const gridHtml = result.grid
            .map(row =>
                row.map(cell => `<div class="sheet-cell">${cell.answer}</div>`).join('')
            ).join('');

        return `<div class="sheet-document">
            ${headerHtml}
            ${instructionsHtml}
            <div class="sheet-grid cols-${gridSize}">${gridHtml}</div>
        </div>`;
    }

    refreshSheetPreview() {
        const gridSize = parseInt(elements.sheet.gridSize.value) as GridSize;

        // Validate pool size with a dry run
        const probe = generateSheet(gridSize, this.settings, this.rng);
        if (!probe.ok) {
            elements.sheet.error.textContent = this.i18n.t('sheet.error-pool', { size: probe.gridSize, found: probe.found, needed: probe.needed });
            elements.sheet.error.hidden = false;
            elements.sheet.preview.innerHTML = '';
            elements.sheet.print.disabled = true;
            return;
        }

        elements.sheet.error.hidden = true;
        elements.sheet.print.disabled = false;

        const copies = Math.max(1, parseInt(elements.sheet.copies.value) || 1);

        const pages: string[] = [];
        for (let i = 0; i < copies; i++) {
            const html = this.buildSheetHtml(gridSize);
            if (!html) break;
            const label = copies > 1
                ? `<p class="sheet-copies-badge">${this.i18n.t('sheet.copy-badge', { number: i + 1, total: copies })}</p>`
                : '';
            pages.push(`<div class="sheet-preview-page">${label}${html}</div>`);
        }

        elements.sheet.preview.innerHTML = pages.join('');
    }

    printSheet() {
        const gridSize = parseInt(elements.sheet.gridSize.value) as GridSize;
        const copies = Math.max(1, parseInt(elements.sheet.copies.value) || 1);

        const pages: string[] = [];
        for (let i = 0; i < copies; i++) {
            const html = this.buildSheetHtml(gridSize);
            if (!html) return;
            pages.push(`<div class="sheet-page">${html}</div>`);
        }

        // The sheets are printed from the page itself: the print styles show
        // only #printSheet.
        elements.sheet.printContainer.innerHTML = pages.join('');
        window.addEventListener('afterprint', () => {
            elements.sheet.printContainer.innerHTML = '';
        }, { once: true });
        window.print();
    }

    history() {
        elements.rounds.dialog.showModal()

        if (!this.rounds.length) {
            elements.rounds.list.innerHTML = `<p>${this.i18n.t('rounds.empty')}</p>`;
            return;
        }

        const roundsHtml = this.rounds.map((round, index) => {
            const date = round.name(this.i18n.dateLocale);
            const exercisesHtml = round.list().map((e, i) =>
                `<tr>
                <td class="col-index">${i + 1}</td>
                <td>${e.expression}</td>
                <td class="col-equals">=</td>
                <td><strong>${e.answer}</strong></td>
                </tr>`
            ).join('');
            return `<div class="round">
                <h3>${this.i18n.t('rounds.heading', { number: index + 1 })} <small>(${date})</small></h3>
                <table><tbody>${exercisesHtml}</tbody></table>
            </div>`;
        }).join('<hr/>');

        elements.rounds.list.innerHTML = `<div class="rounds-history">${roundsHtml}</div>`;
    }
}