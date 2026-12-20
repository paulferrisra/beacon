import { cardRegistry } from './registry';
import type { DashboardCard, DashboardCardContext } from '../../types/dashboard-cards';

/** Cards that share whatever height is left over. The rest take only what they need. */
const FILLS = new Set(['home', 'photo']);

/**
 * Fork: the dashboard sidebar outside edit mode. GridStack gives every card a
 * fixed share of the screen, so a short card left a gap and an empty one
 * (no chores today) still kept its slot. Here each card is as tall as its
 * content, in the order set while editing, and Home takes the rest.
 */
export function SidebarStack({ cards, context, fills = FILLS, className = 'dash-sidebar-stack' }: {
  cards: DashboardCard[];
  context: DashboardCardContext;
  /** Fork: the main column reuses this, with the calendar taking the rest. */
  fills?: ReadonlySet<string>;
  className?: string;
}) {
  const ordered = [...cards].sort((a, b) => (a.layout?.y ?? 0) - (b.layout?.y ?? 0) || (a.layout?.x ?? 0) - (b.layout?.x ?? 0));
  return (
    <div className={className}>
      {ordered.map((card) => {
        const definition = cardRegistry[card.type];
        if (!definition) return null;
        const Component = definition.component;
        return (
          <div key={card.id} className={`dash-sidebar-stack-item dash-sidebar-stack-item--${card.type}${fills.has(card.type) ? ' dash-sidebar-stack-item--fill' : ''}`}>
            <Component config={card.config} context={context} />
          </div>
        );
      })}
    </div>
  );
}
