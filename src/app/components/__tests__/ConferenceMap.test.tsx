import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ConferenceMap } from '../ConferenceMap';
import { CONFERENCE_PATHS } from '../../data/conferenceMapPaths';

// Clicking a conference that hasn't joined yet opened the invite and also posted to
// /api/contact/conference-interest on the website's own address. No server answers that
// route, and the error was swallowed, so the click recorded nothing. The ping is gone;
// the invite still opens.

afterEach(() => vi.restoreAllMocks());

describe('ConferenceMap, a conference that has not joined yet', () => {
  it('opens the invite without calling any server', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null));
    const { container } = render(
      <MemoryRouter>
        <ConferenceMap />
      </MemoryRouter>
    );

    const victoria = container.querySelector(`path[d="${CONFERENCE_PATHS.vic}"]`);
    expect(victoria).not.toBeNull();
    await userEvent.click(victoria!);

    expect(await screen.findByRole('dialog', { name: 'Victorian Conference' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Contact Us' })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:'),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
