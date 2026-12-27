import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Sidebar } from './Sidebar';

function renderSidebar(hiddenTabs: string[] = [], showSettings = true) {
  const onChangeView = vi.fn();
  const { container } = render(
    <Sidebar
      activeView="dashboard"
      onChangeView={onChangeView}
      hiddenTabs={hiddenTabs}
      showSettings={showSettings}
    />,
  );
  const desktop = container.querySelector('.sidebar--desktop') as HTMLElement;
  const mobile = container.querySelector('.mobile-tab-bar') as HTMLElement;
  return { onChangeView, desktop, mobile };
}

function mobileTabLabels(mobile: HTMLElement): string[] {
  return Array.from(mobile.querySelectorAll('.mobile-tab-label')).map((el) => el.textContent ?? '');
}

describe('Sidebar hidden tabs', () => {
  it('shows visible labels on desktop icons (not hover-only titles)', () => {
    const { desktop } = renderSidebar();
    const labels = Array.from(desktop.querySelectorAll('.sidebar-icon-label')).map(
      (el) => el.textContent ?? '',
    );
    expect(labels).toEqual(expect.arrayContaining(['Dashboard', 'People', 'Settings']));
    expect(within(desktop).getByRole('button', { name: 'People' })).toHaveTextContent('People');
  });

  it('shows every tab when nothing is hidden', () => {
    const { desktop, mobile } = renderSidebar();
    expect(within(desktop).getByRole('button', { name: 'Music' })).toBeInTheDocument();
    expect(within(desktop).getByRole('button', { name: 'Photos' })).toBeInTheDocument();
    expect(mobileTabLabels(mobile)).toEqual(['Dashboard', 'People', 'Calendar', 'Lists', 'More']);
  });

  it('leaves hidden tabs out of the sidebar and keeps Settings', () => {
    const { desktop } = renderSidebar(['music', 'photos']);
    expect(within(desktop).queryByRole('button', { name: 'Music' })).toBeNull();
    expect(within(desktop).queryByRole('button', { name: 'Photos' })).toBeNull();
    expect(within(desktop).getByRole('button', { name: 'Settings' })).toBeInTheDocument();
  });

  it('gives a hidden tab\'s bottom-bar slot to the next tab and leaves it out of More', () => {
    const { mobile } = renderSidebar(['grocery', 'photos']);
    expect(mobileTabLabels(mobile)).toEqual(['Dashboard', 'Power', 'People', 'Calendar', 'More']);

    fireEvent.click(within(mobile).getByRole('button', { name: 'More' }));
    const menu = mobile.querySelector('.mobile-more-menu') as HTMLElement;
    expect(within(menu).queryByText('Lists')).toBeNull();
    expect(within(menu).queryByText('Photos')).toBeNull();
    expect(within(menu).getByText('Meals')).toBeInTheDocument();
    expect(within(menu).getByText('Settings')).toBeInTheDocument();
  });

  it('drops the More button when it would be empty', () => {
    const { mobile } = renderSidebar(
      ['home', 'grocery', 'meals', 'recipes', 'tasks', 'leaderboard', 'music', 'photos', 'timer', 'weather'],
      false,
    );
    expect(mobileTabLabels(mobile)).toEqual(['Dashboard', 'People', 'Calendar']);
  });

  it('lights the tapped button up first, then opens the view', async () => {
    const { desktop, onChangeView } = renderSidebar();
    const people = within(desktop).getByRole('button', { name: 'People' });
    fireEvent.click(people);
    expect(people).toHaveClass('sidebar-icon--active');
    expect(onChangeView).not.toHaveBeenCalled();
    await waitFor(() => expect(onChangeView).toHaveBeenCalledWith('people'));
    expect(onChangeView).toHaveBeenCalledTimes(1);
  });
});
