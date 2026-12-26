import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '../src/components/ui/Modal.jsx';

function ModalHarness({ onCloseSpy }) {
  const [open, setOpen] = useState(false);

  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open Dialog
      </button>
      <Modal
        open={open}
        onClose={() => {
          setOpen(false);
          onCloseSpy?.();
        }}
        title="Test Modal"
      >
        <input type="text" aria-label="First field" />
        <button type="button">Submit</button>
      </Modal>
    </div>
  );
}

describe('Modal keyboard accessibility', () => {
  it('traps Tab focus inside dialog, closes on Escape, and restores trigger focus', async () => {
    const user = userEvent.setup();
    const onCloseSpy = vi.fn();
    render(<ModalHarness onCloseSpy={onCloseSpy} />);

    const trigger = screen.getByRole('button', { name: /open dialog/i });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: /test modal/i });
    const closeBtn = screen.getByRole('button', { name: /close dialog/i });
    const firstField = screen.getByLabelText(/first field/i);
    const submitBtn = screen.getByRole('button', { name: /submit/i });

    await waitFor(() => expect(dialog).toHaveFocus());

    // Shift+Tab from dialog wraps to last focusable element (Submit)
    await user.tab({ shift: true });
    expect(submitBtn).toHaveFocus();

    // Tab from last wraps back to first focusable element (Close button)
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Tab forward visits First field then Submit
    await user.tab();
    expect(firstField).toHaveFocus();
    await user.tab();
    expect(submitBtn).toHaveFocus();

    // Escape closes dialog and restores focus to trigger
    await user.keyboard('{Escape}');
    expect(onCloseSpy).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
