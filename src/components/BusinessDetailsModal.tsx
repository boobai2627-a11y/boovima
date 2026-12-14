import {
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Globe,
  Heart,
  Info,
  MapPin,
  Navigation,
  Phone,
  Star,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getCategoryDef } from '../config/categories';
import {
  buildPlacePhotoUrl,
  fetchDrivingTravelTime,
  type DrivingTravelInfo,
} from '../services/googlePlaces';
import type { LocationPoint, PlaceResult } from '../types/business';
import { buildOpenStreetMapUrl, formatDistance } from '../utils/distance';

interface BusinessDetailsModalProps {
  place: PlaceResult | null;
  nearbyPlaces: PlaceResult[];
  centerLocation: LocationPoint | null;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (place: PlaceResult) => void;
  onSelectNearbyPlace: (place: PlaceResult) => void;
}

export function BusinessDetailsModal({
  place,
  nearbyPlaces,
  centerLocation,
  isFavorite,
  onClose,
  onToggleFavorite,
  onSelectNearbyPlace,
}: BusinessDetailsModalProps) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [prevPlaceId, setPrevPlaceId] = useState<string | null>(
    place?.id ?? null,
  );
  const [travelResult, setTravelResult] = useState<{
    placeId: string;
    info: DrivingTravelInfo | null;
  } | null>(null);

  if ((place?.id ?? null) !== prevPlaceId) {
    setPrevPlaceId(place?.id ?? null);
    setActivePhotoIndex(0);
  }

  useEffect(() => {
    if (!place) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [place, onClose]);

  useEffect(() => {
    let cancelled = false;
    if (!place || !centerLocation) return;

    const targetPlaceId = place.id;
    fetchDrivingTravelTime(
      centerLocation.lat,
      centerLocation.lon,
      place.lat,
      place.lon,
    ).then((info) => {
      if (!cancelled) {
        setTravelResult({ placeId: targetPlaceId, info });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [place, centerLocation]);

  const isLoadingTravel = Boolean(
    place && centerLocation && travelResult?.placeId !== place.id,
  );
  const travelInfo =
    place && travelResult?.placeId === place.id ? travelResult.info : null;

  const otherNearby = useMemo(() => {
    if (!place) return [];
    return nearbyPlaces.filter((item) => item.id !== place.id).slice(0, 8);
  }, [nearbyPlaces, place]);

  if (!place) return null;

  const category = getCategoryDef(place.categoryId);
  const photos = place.photos ?? [];
  const hasPhotos = photos.length > 0;
  const safePhotoIndex = hasPhotos
    ? Math.min(activePhotoIndex, photos.length - 1)
    : 0;
  const activePhoto = hasPhotos ? photos[safePhotoIndex] : null;
  const activePhotoUrl = activePhoto
    ? buildPlacePhotoUrl(activePhoto.name, 900)
    : null;

  const statusBadgeClass =
    place.openingStatus.state === 'open'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300'
      : place.openingStatus.state === 'closed'
        ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300'
        : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700/80 dark:bg-[#162038] dark:text-slate-300';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="place-modal-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-[#32CD32]/25 dark:bg-[#0B0B0C]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${category.badgeClass}`}
              >
                {category.label}
              </span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass}`}
              >
                {place.openingStatus.label}
              </span>
            </div>
            <h2
              id="place-modal-title"
              className="mt-2 text-lg font-bold tracking-tight text-zinc-900 dark:text-white sm:text-xl"
            >
              {place.name}
            </h2>
            <p className="text-xs capitalize text-zinc-500 dark:text-zinc-400">
              Type: {place.rawCategoryTag}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close business details"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-600 focus:outline-none focus:ring-2 focus:ring-teal-500/40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 text-sm">
          {/* Genuine Photo Gallery or Direct Google Maps Photos Link */}
          {hasPhotos && activePhotoUrl ? (
            <section aria-label="Business photo gallery" className="space-y-2">
              <div className="relative overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-[#32CD32]/25 dark:bg-[#141518]">
                <img
                  src={activePhotoUrl}
                  alt={`${place.name} photo ${safePhotoIndex + 1} of ${photos.length}`}
                  className="h-56 w-full object-cover sm:h-64"
                />
                {photos.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePhotoIndex((prev) =>
                          prev <= 0 ? photos.length - 1 : prev - 1,
                        )
                      }
                      aria-label="Previous photo"
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full bg-slate-950/70 p-1.5 text-white transition hover:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActivePhotoIndex((prev) => (prev + 1) % photos.length)
                      }
                      aria-label="Next photo"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full bg-slate-950/70 p-1.5 text-white transition hover:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                    <span className="absolute bottom-2.5 right-2.5 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-medium text-white">
                      {safePhotoIndex + 1} / {photos.length}
                    </span>
                  </>
                )}
              </div>

              {photos.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {photos.map((photo, idx) => {
                    const thumbUrl = buildPlacePhotoUrl(photo.name, 200);
                    if (!thumbUrl) return null;
                    return (
                      <button
                        key={photo.name}
                        type="button"
                        onClick={() => setActivePhotoIndex(idx)}
                        aria-label={`View photo ${idx + 1}`}
                        className={`h-14 w-20 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                          idx === safePhotoIndex
                            ? 'border-[#32CD32] ring-2 ring-[#32CD32]/35'
                            : 'border-transparent opacity-75 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={thumbUrl}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {activePhoto?.attribution && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Photo credit: {activePhoto.attribution}
                </p>
              )}
            </section>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-xs dark:border-[#32CD32]/20 dark:bg-[#141518]">
              <span className="text-zinc-600 dark:text-zinc-300">
                No uploaded OpenStreetMap photo for this listing.
              </span>
              <a
                href={
                  place.openStreetMapUrl ||
                  buildOpenStreetMapUrl(place.lat, place.lon)
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#32CD32] px-3 py-1 text-[11px] font-bold text-[#0B0B0C] transition hover:brightness-110"
              >
                <span>View on OpenStreetMap</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {/* Distance & Travel Time Metrics (clearly separated, never conflated) */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-[#17171c]">
              <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <MapPin className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                <span>Straight-line Distance</span>
              </div>
              <p className="mt-1 text-base font-bold tabular-nums text-zinc-900 dark:text-white">
                {formatDistance(place.distanceMeters)}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-[#17171c]">
              <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <Navigation className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                <span>Est. Driving Travel Time</span>
              </div>
              <p className="mt-1 text-base font-bold tabular-nums text-zinc-900 dark:text-white">
                {isLoadingTravel
                  ? 'Checking...'
                  : travelInfo
                    ? travelInfo.durationText
                    : 'Not available'}
              </p>
              {travelInfo?.roadDistanceText && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Road route: {travelInfo.roadDistanceText}
                </p>
              )}
            </div>
          </div>

          {/* Business Information Section */}
          <section
            aria-label="Business details"
            className="rounded-2xl border border-zinc-200/90 bg-zinc-50/50 p-4 dark:border-zinc-800 dark:bg-[#17171c]/70"
          >
            <dl className="space-y-3">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <div>
                  <dt className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Address
                  </dt>
                  <dd className="text-zinc-900 dark:text-zinc-100">
                    {place.address ?? 'Not available'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <div className="min-w-0 flex-1">
                  <dt className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Opening Hours &amp; Status
                  </dt>
                  <dd className="text-zinc-900 dark:text-zinc-100">
                    {place.openingStatus.rawHours
                      ? `${place.openingStatus.label} — ${place.openingStatus.rawHours}`
                      : place.openingStatus.label}
                  </dd>
                  {place.openingStatus.weekdayHours &&
                    place.openingStatus.weekdayHours.length > 0 && (
                      <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600 dark:text-slate-400">
                        {place.openingStatus.weekdayHours.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    )}
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Star className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <div>
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Rating
                  </dt>
                  <dd className="text-slate-900 dark:text-slate-100">
                    {place.rating
                      ? `${place.rating} / 5${
                          place.ratingCount
                            ? ` (${place.ratingCount} reviews)`
                            : ''
                        }`
                      : 'Not available'}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <div>
                  <dt className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Phone
                  </dt>
                  <dd className="text-zinc-900 dark:text-zinc-100">
                    {place.phone ? (
                      <a
                        href={`tel:${place.phone}`}
                        className="text-teal-700 hover:underline dark:text-teal-400"
                      >
                        {place.phone}
                      </a>
                    ) : (
                      'Not available'
                    )}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Globe className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Website
                  </dt>
                  <dd className="truncate text-zinc-900 dark:text-zinc-100">
                    {place.website ? (
                      <a
                        href={
                          place.website.startsWith('http')
                            ? place.website
                            : `https://${place.website}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-700 hover:underline dark:text-teal-400"
                      >
                        {place.website}
                      </a>
                    ) : (
                      'Not available'
                    )}
                  </dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
                <div>
                  <dt className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Established / Years in business
                  </dt>
                  <dd className="text-zinc-900 dark:text-zinc-100">
                    {place.established ?? 'Not available'}
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          {/* Transparent Data Limitations Box */}
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
              <Info className="h-3.5 w-3.5 text-emerald-600 dark:text-[#32CD32]" />
              <span>Data Transparency</span>
            </div>
            <p className="mt-1 leading-relaxed">
              Menu, prices, ratings, and live offers: <strong>Not available</strong> unless
              provided by OpenStreetMap tags. Only verified OpenStreetMap fields are shown.
              Location:{' '}
              <code className="text-[11px]">
                {place.lat.toFixed(5)}, {place.lon.toFixed(5)}
              </code>
            </p>
          </div>

          {/* Nearby Businesses stacked one after another */}
          {otherNearby.length > 0 && (
            <section aria-label="Nearby businesses" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Nearby Places
                </h3>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Click any place to view details
                </span>
              </div>

              <div className="flex flex-col gap-2.5">
                {otherNearby.map((item) => {
                  const itemCat = getCategoryDef(item.categoryId);
                  const thumbPhoto = item.photos?.[0]
                    ? buildPlacePhotoUrl(item.photos[0].name, 240)
                    : null;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectNearbyPlace(item)}
                      className="flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white p-2.5 text-left transition hover:border-teal-500/60 hover:bg-teal-50/30 focus:outline-none focus:ring-2 focus:ring-teal-500/30 dark:border-zinc-800 dark:bg-[#17171c] dark:hover:border-teal-500/60 dark:hover:bg-zinc-800"
                    >
                      <div className="flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-[#111115]">
                        {thumbPhoto ? (
                          <img
                            src={thumbPhoto}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Building2
                            className="h-5 w-5 text-zinc-400 dark:text-zinc-500"
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-zinc-900 dark:text-white">
                          {item.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                          <span className="truncate">{itemCat.label}</span>
                          <span>•</span>
                          <span className="font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                            {formatDistance(item.distanceMeters)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
          <a
            href={
              place.openStreetMapUrl ||
              buildOpenStreetMapUrl(place.lat, place.lon)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#32CD32] px-4 py-2 text-xs font-bold text-[#0B0B0C] shadow-[0_0_16px_rgba(50,205,50,0.3)] transition hover:brightness-110 focus:outline-none focus:ring-2 focus:ring-[#32CD32]/45"
          >
            <ExternalLink className="h-4 w-4" />
            <span>OpenStreetMap</span>
          </a>

          <button
            type="button"
            onClick={() => onToggleFavorite(place)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-rose-500/30 ${
              isFavorite
                ? 'border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-400'
                : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
            }`}
          >
            <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
            <span>{isFavorite ? 'Saved' : 'Save'}</span>
          </button>

          <a
            href={
              place.openStreetMapUrl ||
              buildOpenStreetMapUrl(place.lat, place.lon)
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-xl border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-600 transition hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            OpenStreetMap
          </a>
        </div>
      </div>
    </div>
  );
}
