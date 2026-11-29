import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteGameFeedback, listGameFeedback, saveGameFeedback } from '../src/core/GameFeedbackStore';
import { sendFeedback } from '../src/core/FeedbackApi';
import { GameFeedbackDialog } from '../src/ui/GameFeedbackDialog';
import { GameUI } from '../src/ui/GameUI';
import { SettingsView } from '../src/ui/SettingsView';

vi.mock('../src/core/FeedbackApi', () => ({
  sendFeedback: vi.fn(),
}));

vi.mock('../src/core/GameFeedbackStore', () => ({
  saveGameFeedback: vi.fn(),
  listGameFeedback: vi.fn(),
  deleteGameFeedback: vi.fn(),
}));

describe('game feedback entry points', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it.each([false, true])('preserves the game pause state (already paused: %s)', alreadyPaused => {
    vi.spyOn(GameFeedbackDialog.prototype, 'open').mockImplementation(() => {});
    const onPause = vi.fn();
    const onResume = vi.fn();
    const ui = new GameUI({
      gameId: 'catQuarters',
      gameName: 'Cat Quarters',
      onHome: vi.fn(),
      onPause,
      onResume,
      onRestart: vi.fn(),
      soundEnabled: true,
      vibrationEnabled: true,
      onSoundToggle: vi.fn(),
      onVibrationToggle: vi.fn(),
    });
    ui.mount();
    if (alreadyPaused) ui.pause();
    const button = document.querySelector<HTMLButtonElement>('.feedback-btn')!;
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    button.click();
    expect(document.activeElement).toBe(button);
    expect(ui.isFeedbackOpen()).toBe(true);
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(ui.closeFeedback(true)).toBe(true);
    expect(ui.isFeedbackOpen()).toBe(false);
    expect(onResume).toHaveBeenCalledTimes(alreadyPaused ? 0 : 1);
    ui.unmount();
  });

  it('shows local feedback as text in Settings and deletes it with confirmation', async () => {
    vi.mocked(listGameFeedback).mockResolvedValue([
      { id: 1, gameId: 'catQuarters', gameName: 'Cat Quarters', text: '<b>More cats</b>', createdAt: 1 },
    ]);
    vi.mocked(deleteGameFeedback).mockResolvedValue();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const view = new SettingsView({ onBack: vi.fn() });
    view.mount();

    await vi.waitFor(() => expect(document.querySelector('.feedback-inbox-list p')?.textContent)
      .toBe('<b>More cats</b>'));
    expect(document.querySelector('.feedback-inbox-list b')).toBeNull();
    const remove = document.querySelector<HTMLButtonElement>('.feedback-inbox-list button')!;
    remove.click();
    expect(deleteGameFeedback).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    remove.click();
    await vi.waitFor(() => expect(document.querySelector('.feedback-inbox-list li')).toBeNull());
    expect(deleteGameFeedback).toHaveBeenCalledWith(1);
    view.unmount();
  });

  it('sends the note and rating to the Kipu team and keeps a copy on the device', async () => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.open = true; };
      HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      };
    }
    vi.mocked(saveGameFeedback).mockResolvedValue();
    vi.mocked(sendFeedback).mockResolvedValue(true);
    const dialog = new GameFeedbackDialog({ gameId: 'yarnPop', gameName: 'Yarn Pop', onClose: vi.fn() });
    dialog.open();

    expect(document.querySelector('.game-feedback-privacy')?.textContent).toContain('don’t write your name');
    const save = document.querySelector<HTMLButtonElement>('.game-feedback-dialog button[type="submit"]')!;
    expect(save.getAttribute('aria-disabled')).toBe('true');
    const loved = document.querySelector<HTMLInputElement>('input[name="game-feedback-rating"][value="3"]')!;
    loved.checked = true;
    loved.dispatchEvent(new Event('change'));
    const text = document.querySelector<HTMLTextAreaElement>('#game-feedback-text')!;
    text.value = 'More yarn please';
    text.dispatchEvent(new Event('input'));
    expect(save.getAttribute('aria-disabled')).toBe('false');

    document.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('.game-feedback-status')?.textContent)
      .toBe('Thanks! Your feedback was sent to the Kipu team.'));
    expect(sendFeedback).toHaveBeenCalledWith({ gameId: 'yarnPop', gameName: 'Yarn Pop', text: 'More yarn please', rating: 3, website: '' });
    expect(saveGameFeedback).toHaveBeenCalledWith({ gameId: 'yarnPop', gameName: 'Yarn Pop', text: 'More yarn please', rating: 3, audio: undefined });
    dialog.destroy();
  });
});
