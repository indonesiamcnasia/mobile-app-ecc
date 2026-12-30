import {
  PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { getSeriesCatalog } from '@/services/series/series-catalog-service';
import { getVideoFeed } from '@/services/videos/video-service';
import type { Video } from '@/types/video';

type VideoCatalogContextValue = {
  readonly videos: readonly Video[];
  /**
   * VISUAL-1: series cover artwork, keyed by `seriesId`.
   *
   * The feed contract carries `thumbnailUrl` but production populates it for
   * 0 of 40 videos, so a feed card had no real artwork to show and fell back to
   * a near-black surface. `GET /series` DOES carry `coverUrl`, populated for
   * 4/4 series, and every feed video's `seriesId` matches one of them - so the
   * artwork already exists, it simply lives on a different endpoint.
   *
   * Fetched ONCE here, alongside the feed, and joined by id. Never per cell.
   * Values are presigned URLs: pass them to `<Image>`, never to a log.
   */
  readonly seriesCoverUrlById: ReadonlyMap<string, string>;
  /**
   * Published episode count per series, keyed by `seriesId`, straight from
   * the same `GET /series` aggregate the cover join above already reads
   * (`CatalogSeries.episodeCount`). Joined here - not refetched - so a
   * screen that needs "episode N of TOTAL" (e.g. Saved) never issues a
   * second request for data already in hand.
   */
  readonly seriesEpisodeCountById: ReadonlyMap<string, number>;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly refresh: () => void;
};

const VideoCatalogContext = createContext<VideoCatalogContextValue | null>(null);

export function VideoCatalogProvider({ children }: PropsWithChildren) {
  const [videos, setVideos] = useState<readonly Video[]>([]);
  const [seriesCoverUrlById, setSeriesCoverUrlById] = useState<ReadonlyMap<string, string>>(
    new Map()
  );
  const [seriesEpisodeCountById, setSeriesEpisodeCountById] = useState<ReadonlyMap<string, number>>(
    new Map()
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Only settles state inside the then/catch continuations (never
  // synchronously), so it is safe to call directly from the mount effect.
  const fetchVideos = useCallback(() => {
    const requestId = ++requestIdRef.current;

    // The cover join is deliberately a SEPARATE, non-blocking promise: artwork
    // is an enhancement, and a failing/slow `/series` must never delay or fail
    // the feed itself. If it never resolves, cards simply fall back exactly as
    // they do today.
    getSeriesCatalog()
      .then((series) => {
        if (!isMountedRef.current || requestIdRef.current !== requestId) {
          return;
        }

        setSeriesCoverUrlById(
          new Map(
            series
              .filter((entry): entry is typeof entry & { coverUrl: string } => !!entry.coverUrl)
              .map((entry) => [entry.id, entry.coverUrl])
          )
        );
        setSeriesEpisodeCountById(new Map(series.map((entry) => [entry.id, entry.episodeCount])));
      })
      .catch(() => {
        // Artwork is optional. A failure here leaves the branded fallback in
        // place and is not surfaced as a feed error.
      });

    return getVideoFeed()
      .then((fetchedVideos) => {
        if (!isMountedRef.current || requestIdRef.current !== requestId) {
          return;
        }

        setVideos(fetchedVideos);
        setError(null);
        setIsLoading(false);
      })
      .catch((caughtError: unknown) => {
        if (!isMountedRef.current || requestIdRef.current !== requestId) {
          return;
        }

        setError(caughtError instanceof Error ? caughtError : new Error('Failed to load videos.'));
        setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    void fetchVideos();
  }, [fetchVideos]);

  // Resets loading/error synchronously before re-fetching. Only ever called
  // from a user-triggered event handler (e.g. a Retry button), never from
  // inside an effect.
  const refresh = useCallback(() => {
    setIsLoading(true);
    setError(null);
    void fetchVideos();
  }, [fetchVideos]);

  const contextValue = useMemo<VideoCatalogContextValue>(
    () => ({ videos, seriesCoverUrlById, seriesEpisodeCountById, isLoading, error, refresh }),
    [videos, seriesCoverUrlById, seriesEpisodeCountById, isLoading, error, refresh]
  );

  return (
    <VideoCatalogContext.Provider value={contextValue}>{children}</VideoCatalogContext.Provider>
  );
}

export function useVideoCatalog(): VideoCatalogContextValue {
  const contextValue = useContext(VideoCatalogContext);

  if (!contextValue) {
    throw new Error('useVideoCatalog must be used within VideoCatalogProvider');
  }

  return contextValue;
}
