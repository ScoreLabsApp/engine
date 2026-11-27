// @vitest-environment jsdom
import { ThemeProvider, createTheme } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TextDialog } from '../../src/components/TextDialog';

const Wrapper = ({ children }: { children: React.ReactNode }) => (
  <ThemeProvider theme={createTheme()}>{children}</ThemeProvider>
);

/**
 * Enter is the primary action of these dialogs. It used to be handled only by
 * the text field, so whenever focus landed somewhere else — which it does when
 * the dialog's own transition beats `autoFocus` — Enter hit whichever button
 * had focus and the dialog closed without applying anything.
 */
describe('TextDialog', () => {
  const setup = (props: Partial<React.ComponentProps<typeof TextDialog>> = {}) => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(
      <Wrapper>
        <TextDialog
          open
          onClose={onClose}
          onSave={onSave}
          title="Staff text"
          label="Text"
          {...props}
        />
      </Wrapper>,
    );
    return { onSave, onClose };
  };

  it('saves what is in the field when Enter is pressed in the field', () => {
    const { onSave, onClose } = setup();

    const input = screen.getByLabelText('Text');
    fireEvent.change(input, { target: { value: 'con sord.' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSave).toHaveBeenCalledWith('con sord.');
    expect(onClose).toHaveBeenCalled();
  });

  it('saves on Enter even when focus is on a button rather than the field', () => {
    const { onSave } = setup();

    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'pizz.' } });
    // The exact case that used to close the dialog and discard the text.
    fireEvent.keyDown(screen.getByRole('button', { name: /cancel/i }), { key: 'Enter' });

    expect(onSave).toHaveBeenCalledWith('pizz.');
  });

  it('does not save twice for a single Enter', () => {
    const { onSave } = setup();

    fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'arco' } });
    fireEvent.keyDown(screen.getByLabelText('Text'), { key: 'Enter' });

    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('leaves plain Enter to the text in a multiline dialog, and saves on Cmd+Enter', () => {
    const { onSave } = setup({ multiline: true });

    const input = screen.getByLabelText('Text');
    fireEvent.change(input, { target: { value: 'first line' } });

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: 'Enter', metaKey: true });
    expect(onSave).toHaveBeenCalledWith('first line');
  });
});
