import {
  Clock,
  Coffee,
  Cross,
  GraduationCap,
  Heart,
  Info,
  Landmark,
  MapPin,
  Navigation,
  Pill,
  Plane,
  School,
  ShoppingBag,
  Smartphone,
  Star,
  Store,
  Train,
  Utensils,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { getCategoryDef } from '../config/categories';
import { buildPlacePhotoUrl } from '../services/googlePlaces';
import type { BusinessCategoryId, PlaceResult } from '../types/business';
import { buildOpenStreetMapUrl, formatDistance } from '../utils/distance';
import type { ResultsViewMode } from './FilterBar';

interface BusinessCardProps {
  place: PlaceResult;
  isSelected: boolean;
  isFavorite: boolean;
  viewMode?: ResultsViewMode;
  onSelect: (place: PlaceResult) => void;
  onOpenDetails: (place: PlaceResult) => void;
  onToggleFavorite: (place: PlaceResult) => void;
}

function CategoryTileIcon({
  categoryId,
  color,
  className,
}: {
  categoryId: BusinessCategoryId;
  color: string;
  className: string;
}) {
  const props = { className, style: { color }, 'aria-hidden': true as const };
  switch (categoryId) {
    case 'restaurant':
      return <Utensils {...props} />;
    case 'cafe':
      return <Coffee {...props} />;
    case 'grocery':
      return <Store {...props} />;
    case 'mobile':
      return <Smartphone {...props} />;
    case 'pharmacy':
      return <Pill {...props} />;
    case 'mall':
      return <ShoppingBag {...props} />;
    case 'hospital':
      return <Cross {...props} />;
    case 'school':
      return <School {...props} />;
    case 'college':
      return <GraduationCap {...props} />;
    case 'railway':
      return <Train {...props} />;
    case 'airport':
      return <Plane {...props} />;
    case 'temple':
      return <Landmark {...props} />;
    default:
      return <Wrench {...props} />;
  }
}

export function BusinessCard({
  place,
  isSelected,
  isFavorite,
  viewMode = 'list',
  onSelect,
  onOpenDetails,
  onToggleFavorite,
}: BusinessCardProps) {
  const category = getCategoryDef(place.categoryId);

  const rawThumbUrl = place.photos?.[0]
    ? buildPlacePhotoUrl(place.photos[0].name, 260)
    : null;
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const thumbUrl = rawThumbUrl && failedUrl !== rawThumbUrl ? rawThumbUrl : null;

  const statusPill =
    place.openingStatus.state === 'open'
      ? {
          dotClass: 'bg-emerald-400',
          wrapClass:
            'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
          label: 'Open Now',
        }
      : place.openingStatus.state === 'closed'
        ? {
            dotClass: 'bg-rose-400',
            wrapClass:
              'border-rose-500/30 bg-rose-500/15 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300',
            label: 'Closed',
          }
        : {
            dotClass: 'bg-slate-400',
            wrapClass:
              'border-slate-300/80 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300',
            label: 'Hours N/A',
          };

  // Trim day prefix like "Sunday: 8:00 AM – 10:00 PM" -> "8:00 AM – 10:00 PM"
  const compactHours = place.openingStatus.rawHours
    ? place.openingStatus.rawHours.replace(/^[A-Za-z]+:\s*/, '')
    : null;

  if (viewMode === 'grid') {
    return (
      <article
        id={`place-card-${place.id}`}
        onClick={() => onSelect(place)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(place);
          }
        }}
        aria-selected={isSelected}
        className={`group flex cursor-pointer flex-col justify-between rounded-2xl border p-2.5 transition-all focus:outline-none focus:ring-2 focus:ring-teal-400/50 ${
          isSelected
            ? 'border-[#32CD32] bg-emerald-50/60 shadow-[0_0_24px_rgba(50,205,50,0.22)] dark:border-[#32CD32] dark:bg-[#111912]'
            : 'border-slate-200/90 bg-white/95 hover:border-[#32CD32]/55 dark:border-[#32CD32]/20 dark:bg-[#0B0B0C]/90 dark:hover:border-[#32CD32]/55 dark:hover:bg-[#141618]'
        }`}
      >
        <div>
          <div className="relative h-24 w-full overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100 dark:border-[#32CD32]/20 dark:bg-[#141518]">
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={place.name}
                loading="lazy"
                onError={() => setFailedUrl(rawThumbUrl)}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-teal-500/10 via-transparent to-cyan-500/10">
                <CategoryTileIcon
                  categoryId={place.categoryId}
                  color={category.markerColor}
                  className="h-7 w-7 opacity-80"
                />
              </div>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(place);
              }}
              aria-label={
                isFavorite
                  ? `Remove ${place.name} from favorites`
                  : `Save ${place.name} to favorites`
              }
              aria-pressed={isFavorite}
              className={`absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-md transition ${
                isFavorite
                  ? 'border-rose-400/60 bg-rose-500/90 text-white'
                  : 'border-white/20 bg-slate-950/55 text-white/90 hover:bg-slate-950/80'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between gap-1">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPill.wrapClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusPill.dotClass}`} />
              {statusPill.label}
            </span>
            {place.rating && (
              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                {place.rating}
              </span>
            )}
          </div>

          <h3 className="mt-1.5 truncate text-xs font-bold text-slate-900 dark:text-white">
            {place.name}
          </h3>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {place.address ?? 'Address not available'}
          </p>
        </div>

        <div className="mt-2 flex items-center justify-between gap-1.5 pt-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetails(place);
            }}
            aria-label={`View details for ${place.name}`}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-teal-400/20 dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.1]"
          >
            <Info className="h-3 w-3" />
            Details
          </button>

          <a
            href={
              place.openStreetMapUrl ||
              buildOpenStreetMapUrl(place.lat, place.lon)
            }
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            aria-label={`View ${place.name} on OpenStreetMap`}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-[#32CD32] bg-[#32CD32] px-2.5 text-[11px] font-bold tabular-nums text-[#0B0B0C] shadow-[0_0_12px_rgba(50,205,50,0.3)] transition hover:brightness-110"
          >
            <Navigation className="h-3 w-3" />
            {formatDistance(place.distanceMeters)}
          </a>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`place-card-${place.id}`}
      onClick={() => onSelect(place)}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(place);
        }
      }}
      aria-selected={isSelected}
      className={`group cursor-pointer rounded-2xl border p-3 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#32CD32]/50 ${
        isSelected
          ? 'border-[#32CD32] bg-emerald-50/50 shadow-[0_0_24px_rgba(50,205,50,0.24)] ring-1 ring-[#32CD32]/45 dark:border-[#32CD32] dark:bg-[#111912]'
          : 'border-slate-200/90 bg-white/95 hover:border-[#32CD32]/55 hover:shadow-md dark:border-[#32CD32]/20 dark:bg-[#0B0B0C]/90 dark:hover:border-[#32CD32]/55 dark:hover:bg-[#141618]'
      }`}
    >
      <div className="flex items-stretch gap-3">
        {/* Left Square Thumbnail (Genuine Photo or Crisp Category Tile) */}
        <div className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-100 dark:border-[#32CD32]/20 dark:bg-[#141518]">
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={place.name}
              loading="lazy"
              onError={() => setFailedUrl(rawThumbUrl)}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-teal-500/12 via-transparent to-cyan-500/10 p-2 text-center">
              <CategoryTileIcon
                categoryId={place.categoryId}
                color={category.markerColor}
                className="h-6 w-6"
              />
              <span className="max-w-full truncate text-[9.5px] font-semibold uppercase tracking-wider text-slate-500 dark:text-teal-200/70">
                {category.shortLabel}
              </span>
            </div>
          )}
        </div>

        {/* Right Info Stack */}
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div>
            {/* Status Pill + Single Favorite Heart Circle */}
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${statusPill.wrapClass}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${statusPill.dotClass}`}
                  aria-hidden="true"
                />
                <span>{statusPill.label}</span>
              </span>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFavorite(place);
                }}
                aria-label={
                  isFavorite
                    ? `Remove ${place.name} from favorites`
                    : `Save ${place.name} to favorites`
                }
                aria-pressed={isFavorite}
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition focus:outline-none focus:ring-2 focus:ring-rose-500/30 ${
                  isFavorite
                    ? 'border-rose-300 bg-rose-50 text-rose-600 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-400'
                    : 'border-slate-200/80 bg-white text-slate-400 hover:border-rose-300 hover:text-rose-500 dark:border-[#32CD32]/20 dark:bg-[#141518] dark:text-zinc-300 dark:hover:border-rose-500/40 dark:hover:text-rose-400'
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${isFavorite ? 'fill-current' : ''}`}
                />
              </button>
            </div>

            {/* Business Name */}
            <h3 className="mt-1 truncate text-[14.5px] font-bold tracking-tight text-slate-900 dark:text-white">
              {place.name}
            </h3>

            {/* Rating + Hours */}
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px]">
              <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-100">
                <Star
                  className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400"
                  aria-hidden="true"
                />
                {place.rating ? (
                  <span className="tabular-nums">
                    {place.rating}
                    {place.ratingCount ? (
                      <span className="font-normal text-slate-400 dark:text-slate-400">
                        {' '}
                        ({place.ratingCount})
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="font-normal text-slate-400">No rating</span>
                )}
              </span>

              <span
                className="inline-flex max-w-[145px] items-center gap-1 truncate text-slate-500 dark:text-slate-300/85"
                title={
                  place.openingStatus.rawHours ??
                  'Opening hours not provided by OpenStreetMap'
                }
              >
                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{compactHours ?? 'Hours N/A'}</span>
              </span>
            </div>
          </div>

          {/* Bottom Row: Address + Compact Details & Glowing Distance/Directions Pill */}
          <div className="mt-2 flex items-center justify-between gap-1.5">
            <div className="flex min-w-0 items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
              <MapPin
                className="h-3 w-3 shrink-0 text-slate-400 dark:text-teal-300/60"
                aria-hidden="true"
              />
              <span className="truncate">
                {place.address ?? 'Address not available'}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetails(place);
                }}
                aria-label={`View details for ${place.name}`}
                title="View details"
                className="inline-flex h-6 items-center gap-1 rounded-full border border-slate-200/80 bg-white px-2 text-[10.5px] font-medium text-slate-600 transition hover:border-[#32CD32]/60 hover:text-emerald-700 dark:border-[#32CD32]/25 dark:bg-[#141518] dark:text-zinc-200 dark:hover:border-[#32CD32]/60 dark:hover:text-white"
              >
                <Info className="h-2.5 w-2.5" />
                <span>Details</span>
              </button>

              <a
                href={
                  place.openStreetMapUrl ||
                  buildOpenStreetMapUrl(place.lat, place.lon)
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                aria-label={`View ${place.name} on OpenStreetMap`}
                title={`OpenStreetMap (${formatDistance(place.distanceMeters)})`}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-[#32CD32] bg-[#32CD32] px-2.5 text-[11px] font-bold tabular-nums text-[#0B0B0C] shadow-[0_0_12px_rgba(50,205,50,0.3)] transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#32CD32]/50"
              >
                <Navigation className="h-3 w-3" aria-hidden="true" />
                <span>{formatDistance(place.distanceMeters)}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
