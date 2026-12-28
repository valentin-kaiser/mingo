import type { Music } from '../audio/music';
import type { TrackName } from '../audio/tracks';
import { elements } from './dom';
import { registeredScreens } from './game-switch';

// setupMusicTracks plays the track of the screen that is showing. The screens
// show and hide themselves with the hidden attribute, so watching it needs no
// coupling to the games.
export function setupMusicTracks(music: Music): void {
    const screens: [HTMLElement, TrackName][] = [
        [elements.game.root, 'bingo'],
        [elements.stage, 'bingo'],
        [elements.rhythm.root, 'rhythm'],
        [elements.quiz.root, 'quiz'],
        [elements.tower.root, 'tower'],
        [elements.escape.root, 'escape'],
        [elements.pairs.root, 'pairs'],
        [elements.hub.root, 'menu'],
        [elements.hub.bingoMenu, 'menu'],
    ];

    screens.push(...registeredScreens().map((screen): [HTMLElement, TrackName] => [screen.root, screen.track]));

    const update = (): void => {
        const showing = screens.find(([root]) => !root.hidden);
        music.setTrack(showing ? showing[1] : null);
    };

    const observer = new MutationObserver(update);
    screens.forEach(([root]) => observer.observe(root, { attributes: true, attributeFilter: ['hidden'] }));
    update();
}
