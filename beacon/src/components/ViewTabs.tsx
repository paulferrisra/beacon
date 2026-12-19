/** Fork: a two-or-more-way switch that takes the place of a page title (Meals, Chores, Shopping). */
export function ViewTabs<T extends string>({ tabs, active, onChange, label }: {
  tabs: Array<[T, string]>;
  active: T;
  onChange: (tab: T) => void;
  label: string;
}) {
  return (
    <div className="meals-tabs" role="tablist" aria-label={label}>
      {tabs.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={active === id}
          className={`meals-tab${active === id ? ' meals-tab--active' : ''}`}
          onClick={() => onChange(id)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
