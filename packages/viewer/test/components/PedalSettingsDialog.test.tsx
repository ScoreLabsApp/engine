import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PedalSettingsDialog } from '../../src/components/PedalSettingsDialog';
import { PedalControllerService } from '../../src/services/PedalControllerService';

const store = new Map<string, string>();
const localStorageMock = {
  getItem: vi.fn((key: string) => store.get(key) ?? null),
  setItem: vi.fn((key: string, val: string) => store.set(key, val)),
  removeItem: vi.fn((key: string) => store.delete(key)),
  clear: vi.fn(() => store.clear()),
};
vi.stubGlobal('localStorage', localStorageMock);

describe('PedalSettingsDialog', () => {
  beforeEach(() => {
    store.clear();
    const service = PedalControllerService.getInstance();
    service.applyPreset('pageflip');
  });

  it('renders the dialog when open', () => {
    render(<PedalSettingsDialog open={true} onClose={vi.fn()} />);

    expect(screen.getByText('Page-Turner & Foot Pedals')).toBeInTheDocument();
    expect(
      screen.getByText(/Native Bluetooth BLE support for PageFlip and AirTurn/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Bluetooth Low Energy (BLE)')).toBeInTheDocument();
    expect(screen.getByText('Action & Control Change (CC) Mappings')).toBeInTheDocument();
  });

  it('shows preset options including PageFlip, AirTurn, and MIDI foot pedal', () => {
    render(<PedalSettingsDialog open={true} onClose={vi.fn()} />);

    expect(screen.getByText(/PageFlip: Use Mode 1/i)).toBeInTheDocument();
    expect(screen.getByText(/AirTurn: Use Mode 2/i)).toBeInTheDocument();
  });

  it('lists default actions: Next Page, Previous Page, Play / Pause, Rewind to Start', () => {
    render(<PedalSettingsDialog open={true} onClose={vi.fn()} />);

    expect(screen.getByText('Next Page')).toBeInTheDocument();
    expect(screen.getByText('Previous Page')).toBeInTheDocument();
    expect(screen.getByText('Play / Pause')).toBeInTheDocument();
    expect(screen.getByText('Rewind to Start')).toBeInTheDocument();
  });

  it('calls onClose when Done is clicked', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<PedalSettingsDialog open={true} onClose={onClose} />);

    const doneButton = screen.getByRole('button', { name: /Done/i });
    await user.click(doneButton);

    expect(onClose).toHaveBeenCalled();
  });

  it('enters and exits MIDI Learn mode', async () => {
    const user = userEvent.setup();
    render(<PedalSettingsDialog open={true} onClose={vi.fn()} />);

    const learnButtons = screen.getAllByRole('button', { name: /Learn/i });
    expect(learnButtons.length).toBeGreaterThan(0);

    // Click Learn on the first action
    await user.click(learnButtons[0]);

    // Should show listening indicator
    expect(screen.getByText(/Cancel Learn/i)).toBeInTheDocument();
    expect(screen.getByText(/Listening for pedal input/i)).toBeInTheDocument();

    // Click Cancel Learn
    const cancelButton = screen.getByRole('button', { name: /Cancel Learn/i });
    await user.click(cancelButton);

    expect(screen.queryByText(/Listening for pedal input/i)).not.toBeInTheDocument();
  });
});
