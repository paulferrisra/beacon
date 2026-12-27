import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MusicView } from './MusicView';
import { RADIO_STATIONS } from '../../lib/radio.cjs';
import { DEFAULT_HOME_CONTROL } from '../home-control/settings';
import type { MediaPlayer } from '../types/music';

const spotify: MediaPlayer = { entity_id: 'media_player.spotify', friendly_name: 'Spotify', state: 'playing', media_title: 'A song' };
const kitchen: MediaPlayer = { entity_id: 'media_player.kitchen', friendly_name: 'Kitchen', state: 'idle' };
const [p1] = RADIO_STATIONS;

function show(players: MediaPlayer[], active: MediaPlayer) {
  const on = { play: vi.fn(), pause: vi.fn(), station: vi.fn() };
  render(
    <MusicView
      players={players} activePlayer={active} selectedPlayerId={active.entity_id}
      homeControl={{ ...DEFAULT_HOME_CONTROL, spotifyPlayer: '' }}
      onSelectPlayer={vi.fn()} onPlay={on.play} onPause={on.pause} onNext={vi.fn()} onPrevious={vi.fn()} onSetVolume={vi.fn()}
      onPlayStation={on.station}
    />,
  );
  return on;
}

describe('radio buttons', () => {
  it('plays a station on the chosen speaker', () => {
    const on = show([kitchen, spotify], kitchen);
    fireEvent.click(screen.getByRole('button', { name: 'P1' }));
    expect(on.station).toHaveBeenCalledWith(p1, 'media_player.kitchen');
  });

  it('names the station, drops the track controls and stops on a second tap', () => {
    const playing: MediaPlayer = { ...kitchen, state: 'playing', media_content_id: p1.url, app_name: 'Default Media Receiver' };
    const on = show([playing], playing);
    expect(screen.getByRole('heading', { name: 'P1' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Next track' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'P1' }));
    expect(on.pause).toHaveBeenCalledWith('media_player.kitchen');
    expect(on.station).not.toHaveBeenCalled();
  });
});
