import { useEffect, useMemo, useState } from 'react';
import type { DashboardCardProps } from '../../types/dashboard-cards';
import type { Photo } from '../../types/photos';
import { useTranslation } from '../../i18n';
import { getPhotos } from '../../api/photos';
import { onThisDay } from '../../today/model';

const ROTATE_MS = 5 * 60_000;
const RELOAD_MS = 6 * 60 * 60_000;

/**
 * Fork: one family photo, changed every five minutes. Photos taken on this
 * day in an earlier year go first, labelled "On this day · 5 years ago"
 * (the date comes from the file name your phone gave it).
 */
export function PhotoCard({ context }: DashboardCardProps) {
  const { t } = useTranslation();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [tick, setTick] = useState(0);
  const dayKey = context.now.toDateString();

  useEffect(() => {
    let cancelled = false;
    const load = () => getPhotos(['ha_media', 'local', 'google_photos'], context.photoDirectory)
      .then((list) => { if (!cancelled) setPhotos(list); })
      .catch(() => {});
    load();
    const reload = setInterval(load, RELOAD_MS);
    const rotate = setInterval(() => setTick((n) => n + 1), ROTATE_MS);
    return () => { cancelled = true; clearInterval(reload); clearInterval(rotate); };
  }, [context.photoDirectory]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const memories = useMemo(() => onThisDay(photos, context.now), [photos, dayKey]);
  if (photos.length === 0) return null;

  const pool = memories.length > 0 ? memories : photos.map((photo) => ({ photo, yearsAgo: 0 }));
  const { photo, yearsAgo } = pool[tick % pool.length];
  const open = context.onOpenView ? () => context.onOpenView?.('photos') : undefined;

  return (
    <button type="button" className="photo-card" onClick={open} disabled={!open} aria-label={t('photoCard.open')}>
      <img src={photo.url} alt="" loading="lazy" decoding="async" />
      {yearsAgo > 0 && (
        <span className="photo-card-label">
          {t(yearsAgo === 1 ? 'photoCard.oneYearAgo' : 'photoCard.yearsAgo', { count: yearsAgo })}
        </span>
      )}
    </button>
  );
}
