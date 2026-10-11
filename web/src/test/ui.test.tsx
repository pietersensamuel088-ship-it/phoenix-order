import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { confirmAction } from '../app/ui';
import { renderWithProviders } from './render';

const ask = (options: Parameters<typeof confirmAction>[0]) => { let answer!: Promise<boolean>; act(() => { answer = confirmAction(options); }); return answer; };

describe('confirmAction', () => {
  it('resolves true on confirm', async () => {
    renderWithProviders(<div />);
    const answer = ask({ title: 'Remove blacklist PO-1?', message: 'Embed will be marked removed.', confirmLabel: 'Remove', danger: true });
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await expect(answer).resolves.toBe(true);
  });
  it('resolves false on cancel', async () => {
    renderWithProviders(<div />);
    const answer = ask({ title: 'Sign out?' });
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await expect(answer).resolves.toBe(false);
  });
  it('resolves false on Escape', async () => {
    renderWithProviders(<div />);
    const answer = ask({ title: 'Delete?' });
    await screen.findByRole('button', { name: 'Confirm' });
    await userEvent.keyboard('{Escape}');
    await expect(answer).resolves.toBe(false);
  });
});
