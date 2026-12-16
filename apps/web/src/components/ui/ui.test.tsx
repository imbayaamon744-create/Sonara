import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { Avatar } from './avatar';
import { Button } from './button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './dialog';
import { IconButton } from './icon-button';
import { MediaCard } from './media-card';
import { ActionMenuButton } from './menu';
import { Slider } from './slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';
import { TooltipProvider } from './tooltip';
import { TrackRow, type TrackRowData } from './track-row';

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <TooltipProvider>{ui}</TooltipProvider>
    </MemoryRouter>,
  );

const TRACK: TrackRowData = {
  id: 't1',
  title: 'Midnight Signals',
  artists: [
    { id: 'a1', name: 'Nova Lane' },
    { id: 'a2', name: 'Juno' },
  ],
  album: { id: 'al1', title: 'Afterglow City' },
  durationMs: 214_000,
  isPreview: true,
  explicit: true,
};

describe('Button', () => {
  it('defaults to type=button and handles loading', () => {
    wrap(<Button loading>Save</Button>);
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
  });

  it('renders as a link with asChild', () => {
    wrap(
      <Button asChild>
        <a href="/x">Go</a>
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', '/x');
  });
});

describe('IconButton', () => {
  it('exposes its label and toggle state', async () => {
    function Toggle() {
      const [on, setOn] = useState(false);
      return <IconButton label="Shuffle" icon={<span />} active={on} onClick={() => setOn(!on)} />;
    }
    wrap(<Toggle />);
    const btn = screen.getByRole('button', { name: 'Shuffle' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(btn);
    expect(btn).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('Slider', () => {
  it('is keyboard operable and announces value text', async () => {
    const onChange = vi.fn();
    wrap(
      <Slider
        label="Volume"
        value={50}
        max={100}
        step={5}
        onValueChange={onChange}
        getValueText={(v) => `${v}%`}
      />,
    );
    const thumb = screen.getByRole('slider', { name: 'Volume' });
    expect(thumb).toHaveAttribute('aria-valuetext', '50%');
    thumb.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith(55);
    await userEvent.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith(100);
  });

  it('clamps out-of-range values', () => {
    wrap(<Slider label="Seek" value={500} max={100} />);
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('Tabs', () => {
  it('switches panels with arrow keys', async () => {
    wrap(
      <Tabs defaultValue="a">
        <TabsList aria-label="Filters">
          <TabsTrigger value="a">Songs</TabsTrigger>
          <TabsTrigger value="b">Artists</TabsTrigger>
        </TabsList>
        <TabsContent value="a">Songs panel</TabsContent>
        <TabsContent value="b">Artists panel</TabsContent>
      </Tabs>,
    );
    screen.getByRole('tab', { name: 'Songs' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Artists' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Artists panel');
  });
});

describe('Dialog', () => {
  it('opens, traps focus, closes on Escape and restores focus', async () => {
    wrap(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Open</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Create playlist</DialogTitle>
          <DialogDescription>Name it</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Create playlist' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});

describe('ActionMenuButton', () => {
  it('opens a menu and runs the selected action', async () => {
    const onSelect = vi.fn();
    wrap(
      <ActionMenuButton
        label="More options"
        items={[
          { id: 'q', label: 'Add to queue', onSelect },
          { kind: 'separator', id: 's' },
          { id: 'd', label: 'Delete', onSelect: vi.fn(), disabled: true },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'More options' }));
    const menu = await screen.findByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: 'Delete' })).toHaveAttribute('data-disabled');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Add to queue' }));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});

describe('TrackRow', () => {
  it('renders metadata, badges and accessible controls', () => {
    wrap(<TrackRow track={TRACK} index={3} onPlay={vi.fn()} onToggleLike={vi.fn()} />);
    expect(screen.getByText('Midnight Signals')).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByText('Explicit')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Nova Lane' })).toHaveAttribute('href', '/artist/a1');
    expect(screen.getByRole('link', { name: 'Afterglow City' })).toHaveAttribute(
      'href',
      '/album/al1',
    );
    expect(screen.getByText('3:34')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Play Midnight Signals by Nova Lane, Juno' }),
    ).toBeInTheDocument();
  });

  it('plays on double-click and via the play button; toggles like', async () => {
    const onPlay = vi.fn();
    const onToggleLike = vi.fn();
    wrap(<TrackRow track={TRACK} onPlay={onPlay} onToggleLike={onToggleLike} />);
    await userEvent.dblClick(screen.getByText('Midnight Signals'));
    expect(onPlay).toHaveBeenCalledWith(TRACK);
    await userEvent.click(screen.getByRole('button', { name: /^Play Midnight Signals/ }));
    expect(onPlay).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole('button', { name: 'Save to Liked Songs' }));
    expect(onToggleLike).toHaveBeenCalledWith(TRACK);
  });

  it('plays on a single tap, even where click events report a mouse (WebKit)', () => {
    const onPlay = vi.fn();
    wrap(<TrackRow track={TRACK} onPlay={onPlay} />);
    const title = screen.getByText('Midnight Signals');
    fireEvent.click(title); // mouse single click: no playback
    expect(onPlay).not.toHaveBeenCalled();
    fireEvent.touchStart(title);
    fireEvent.click(title);
    expect(onPlay).toHaveBeenCalledOnce();
  });

  it('does not play when double-clicking a link inside the row', async () => {
    const onPlay = vi.fn();
    wrap(<TrackRow track={TRACK} onPlay={onPlay} />);
    await userEvent.dblClick(screen.getByRole('link', { name: 'Nova Lane' }));
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('shows pause state for the active, playing track', async () => {
    const onPause = vi.fn();
    wrap(
      <TrackRow
        track={TRACK}
        isActive
        isPlaying
        isLiked
        onPause={onPause}
        onToggleLike={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Remove from Liked Songs' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: /^Pause Midnight Signals/ }));
    expect(onPause).toHaveBeenCalledOnce();
  });
});

describe('MediaCard', () => {
  it('is a link with a separate (non-nested) play button', async () => {
    const onPlay = vi.fn();
    wrap(
      <MediaCard
        kind="album"
        title="Afterglow City"
        subtitle="Nova Lane"
        href="/album/al1"
        onPlay={onPlay}
      />,
    );
    const link = screen.getByRole('link', { name: 'Afterglow City' });
    expect(link).toHaveAttribute('href', '/album/al1');
    const play = screen.getByRole('button', { name: 'Play Afterglow City' });
    expect(link).not.toContainElement(play);
    await userEvent.click(play);
    expect(onPlay).toHaveBeenCalledOnce();
  });
});

describe('Avatar', () => {
  it('falls back to initials with an accessible name', () => {
    wrap(<Avatar name="Nova Lane" />);
    expect(screen.getByText('NL')).toBeInTheDocument();
    expect(screen.getByText('Nova Lane')).toHaveClass('sr-only');
  });
});
