import type { Exercise } from "../problems/exercise";

export const elements = {
  expression: $('#expression'),
  note: $('#note'),
  list: $('#list'),
  bingo: $button('#bingo'),
  next: $button('#next'),
  new: $button('#new'),
  continue: $button('#continue'),
  reset: $button('#reset'),
  controls: $('#controls'),
  board: $('#board'),
  celebration: $('#celebration'),
  progress: $('#progress'),
  rounds: {
    dialog: $dialog('#roundsDialog'),
    open: $button('#roundsOpen'),
    close: $button('#roundsClose'),
    list: $('#roundsList'),
  },
  sheet: {
    dialog: $dialog('#sheetDialog'),
    open: $button('#sheetOpen'),
    close: $button('#sheetClose'),
    gridSize: $select('#sheetGridSize'),
    preview: $('#sheetPreview'),
    error: $('#sheetError'),
    print: $button('#sheetPrint'),
    regenerate: $button('#sheetRegenerate'),
    printContainer: $('#printSheet'),
    showLogo: $input('#sheetShowLogo'),
    showInstructions: $input('#sheetShowInstructions'),
    copies: $input('#sheetCopies'),
  },
  effects: {
    dialog: $dialog('#settings'),
    open: $button('#settingsOpen'),
    close: $button('#settingsClose'),
    timePressure: $select('#fx-time-pressure'),
    tabs: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-settings-tab]')),
    panels: Array.from(document.querySelectorAll<HTMLElement>('[data-settings-panel]')),
    done: $button('#effectsDone'),
    preset: $select('#fx-preset'),
    allOff: $button('#fx-all-off'),
    motion: $select('#fx-motion'),
    shake: $input('#fx-shake'),
    particles: $input('#fx-particles'),
    music: $input('#fx-music'),
    flashes: $input('#fx-flashes'),
    background: $input('#fx-background'),
    haptics: $input('#fx-haptics'),
    preview: $button('#fx-preview'),
    theme: $select('#fx-theme'),
    fontScale: $select('#fx-font-scale'),
    lineSpacing: $select('#fx-line-spacing'),
    readable: $input('#fx-readable'),
    largeTargets: $input('#fx-large-targets'),
    language: $select('#fx-language'),
  },
  welcome: {
    dialog: $dialog('#welcomeDialog'),
    presets: Array.from(document.querySelectorAll<HTMLButtonElement>('#welcomeDialog [data-preset]')),
    allOff: $button('#welcome-all-off'),
    preview: $button('#welcome-preview'),
    done: $button('#welcome-done'),
  },
  stage: $('main.stage'),
  footer: $('footer'),
  hub: {
    root: $('#hub'),
    bingoMenu: $('#bingo-menu'),
    bingoMenuOpen: $button('#bingoMenuOpen'),
    bingoMenuBack: $button('#bingo-menu-back'),
    bingoSettingsOpen: $button('#bingoSettingsOpen'),
    boardOpen: $button('#boardOpen'),
    boardHome: $button('#boardHome'),
    liveButtons: [...document.querySelectorAll<HTMLButtonElement>('[data-live-game]')],
  },
  game: {
    root: $('#game'),
    roomOpen: $button('#game-room-open'),
    leave: $button('#game-leave'),
    status: $('#game-status'),
    error: $('#game-error'),
    call: $('#game-call'),
    controls: $('#game-controls'),
    gridSize: $select('#game-grid-size'),
    start: $button('#game-start'),
    draw: $button('#game-draw'),
    newRound: $button('#game-new-round'),
    auto: $input('#game-auto'),
    interval: $select('#game-interval'),
    cardWrap: $('#game-card-wrap'),
    card: $('#game-card'),
    bingo: $button('#game-bingo'),
    feedback: $('#game-feedback'),
    called: $('#game-called'),
    solo: $button('#soloOpen'),
    kind: $select('#game-kind'),
  },
  escape: {
    root: $('#escape'),
    open: $button('#escapeOpen'),
    kind: $select('#escape-kind'),
    roomOpen: $button('#escape-room-open'),
    leave: $button('#escape-leave'),
    status: $('#escape-status'),
    setup: $('#escape-setup'),
    grade: $select('#escape-grade'),
    rooms: $select('#escape-rooms'),
    start: $button('#escape-start'),
    play: $('#escape-play'),
    room: $('#escape-room'),
    locks: $('#escape-locks'),
    hintAll: $button('#escape-hint'),
    result: $('#escape-result'),
    scoresWrap: $('#escape-scores-wrap'),
    scores: $('#escape-scores'),
  },
  pairs: {
    root: $('#pairs'),
    open: $button('#pairsOpen'),
    kind: $select('#pairs-kind'),
    roomOpen: $button('#pairs-room-open'),
    leave: $button('#pairs-leave'),
    status: $('#pairs-status'),
    setup: $('#pairs-setup'),
    grade: $select('#pairs-grade'),
    variant: $select('#pairs-variant'),
    start: $button('#pairs-start'),
    play: $('#pairs-play'),
    moves: $('#pairs-moves'),
    grid: $('#pairs-grid'),
    feedback: $('#pairs-feedback'),
    explanation: $('#pairs-explanation'),
    result: $('#pairs-result'),
    standingsWrap: $('#pairs-standings-wrap'),
    standings: $('#pairs-standings'),
  },
  tower: {
    root: $('#tower'),
    open: $button('#towerOpen'),
    kind: $select('#tower-kind'),
    roomOpen: $button('#tower-room-open'),
    leave: $button('#tower-leave'),
    status: $('#tower-status'),
    setup: $('#tower-setup'),
    grade: $select('#tower-grade'),
    waves: $select('#tower-waves'),
    pace: $select('#tower-pace'),
    start: $button('#tower-start'),
    pause: $button('#tower-pause'),
    hud: $('#tower-hud'),
    wave: $('#tower-wave'),
    baseMeter: $('#tower-base-meter'),
    baseFill: $('#tower-base-fill'),
    score: $('#tower-score'),
    coins: $('#tower-coins'),
    task: $('#tower-task'),
    field: $('#tower-field'),
    lanes: $('#tower-lanes'),
    form: $('#tower-form'),
    answer: $input('#tower-answer'),
    feedback: $('#tower-feedback'),
    miss: $('#tower-miss'),
    missText: $('#tower-miss-text'),
    result: $('#tower-result'),
    scoresWrap: $('#tower-scores-wrap'),
    scores: $('#tower-scores'),
  },
  quiz: {
    root: $('#quiz'),
    open: $button('#quizOpen'),
    kind: $select('#quiz-kind'),
    roomOpen: $button('#quiz-room-open'),
    leave: $button('#quiz-leave'),
    status: $('#quiz-status'),
    setup: $('#quiz-setup'),
    variant: $select('#quiz-variant'),
    play: $select('#quiz-play'),
    playLabel: $('#quiz-play-label'),
    grade: $select('#quiz-grade'),
    count: $select('#quiz-count'),
    time: $select('#quiz-time'),
    start: $button('#quiz-start'),
    boss: $('#quiz-boss'),
    bossArt: $('#quiz-boss-art'),
    bossMeter: $('#quiz-boss-meter'),
    bossHp: $('#quiz-boss-hp'),
    shield: $('#quiz-shield'),
    playArea: $('#quiz-play-area'),
    progress: $('#quiz-progress'),
    timer: $('#quiz-timer'),
    timerFill: $('#quiz-timer-fill'),
    turn: $('#quiz-turn'),
    prompt: $('#quiz-prompt'),
    form: $('#quiz-form'),
    answer: $input('#quiz-answer'),
    feedback: $('#quiz-feedback'),
    reveal: $('#quiz-reveal'),
    answerText: $('#quiz-answer-text'),
    explanation: $('#quiz-explanation'),
    next: $button('#quiz-next'),
    result: $('#quiz-result'),
    resultTitle: $('#quiz-result-title'),
    scoresWrap: $('#quiz-scores-wrap'),
    scores: $('#quiz-scores'),
  },
  rhythm: {
    root: $('#rhythm'),
    open: $button('#rhythmOpen'),
    kind: $select('#rhythm-kind'),
    roomOpen: $button('#rhythm-room-open'),
    leave: $button('#rhythm-leave'),
    status: $('#rhythm-status'),
    setup: $('#rhythm-setup'),
    grade: $select('#rhythm-grade'),
    notes: $select('#rhythm-notes'),
    tempo: $select('#rhythm-tempo'),
    tempoLabel: $('#rhythm-tempo-label'),
    start: $button('#rhythm-start'),
    end: $button('#rhythm-end'),
    newRound: $button('#rhythm-new-round'),
    play: $('#rhythm-play'),
    score: $('#rhythm-score'),
    combo: $('#rhythm-combo'),
    left: $('#rhythm-left'),
    field: $('#rhythm-field'),
    prompt: $('#rhythm-prompt'),
    keys: $('#rhythm-keys'),
    skip: $button('#rhythm-skip'),
    feedback: $('#rhythm-feedback'),
    result: $('#rhythm-result'),
    summary: $('#rhythm-summary'),
    review: $('#rhythm-review'),
    reviewTitle: $('#rhythm-review-title'),
    boardWrap: $('#rhythm-board-wrap'),
    ranking: $('#rhythm-ranking'),
  },
  room: {
    dialog: $dialog('#roomDialog'),
    open: $button('#roomOpen'),
    close: $button('#roomClose'),
    error: $('#roomError'),
    start: $('#roomStart'),
    lobby: $('#roomLobby'),
    autoNames: $input('#room-auto-names'),
    createTeacher: $button('#room-create-teacher'),
    createGroup: $button('#room-create-group'),
    code: $input('#room-code'),
    nickname: $input('#room-nickname'),
    join: $button('#room-join'),
    watch: $button('#room-watch'),
    codeDisplay: $('#room-code-display'),
    status: $('#room-status'),
    roster: $('#room-roster'),
    hostActions: $('#room-host-actions'),
    lock: $input('#room-lock'),
    closeAll: $button('#room-close-all'),
    leave: $button('#room-leave'),
  },
  settings: {
    save: $button('#settingsSave'),
    inputs: {
      addition: $input('#op-addition'),
      subtraction: $input('#op-subtraction'),
      multiplication: $input('#op-multiplication'),
      division: $input('#op-division'),
      maxRange: $input('#max-range'),
      noNegative: $input('#no-negative'),
      wholeDivision: $input('#whole-division'),
      duplicates: $input('#allow-duplicates'),
    },
    labels: {
      maxRange: $('#max-range-label'),
    },
  },
};


export function showExercise(exercise: Exercise | null) {
  if (!exercise) return;
  elements.expression.textContent = exercise.expression;
  elements.expression.dataset.answer = exercise.answer.toString();
  elements.expression.classList.remove('placeholder');
  // Restart the entrance animation for every new exercise.
  elements.expression.classList.remove('pop');
  void elements.expression.offsetWidth;
  elements.expression.classList.add('pop');
}

export function showPlaceholder() {
  elements.expression.textContent = '? ? ?';
  elements.expression.removeAttribute('data-answer');
  elements.expression.classList.add('placeholder');
}


function $(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`Element not found: ${selector}`);
  return el;
}

function $input(selector: string): HTMLInputElement {
  const el = document.querySelector<HTMLInputElement>(selector);
  if (!el) throw new Error(`Input not found: ${selector}`);
  return el;
}

function $button(selector: string): HTMLButtonElement {
  const el = document.querySelector<HTMLButtonElement>(selector);
  if (!el) throw new Error(`Button not found: ${selector}`);
  return el;
}

function $dialog(selector: string): HTMLDialogElement {
  const el = document.querySelector<HTMLDialogElement>(selector);
  if (!el) throw new Error(`Dialog not found: ${selector}`);
  return el;
}

function $select(selector: string): HTMLSelectElement {
  const el = document.querySelector<HTMLSelectElement>(selector);
  if (!el) throw new Error(`Select not found: ${selector}`);
  return el;
}
