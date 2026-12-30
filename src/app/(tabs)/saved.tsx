import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useMemo } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { FontFamily, Palette, Radius } from '@/constants/theme';
import { DiscoverPoster } from '@/features/discover/discover-poster';
import {
  DISCOVER_GRID_GAP,
  POSTER_TITLE_MAX_LINES,
  useDiscoverGrid,
} from '@/features/discover/use-discover-grid';
import { useVideoCatalog } from '@/features/videos/video-catalog-provider';
import { getSavedVideos } from '@/services/videos/video-service';
import { useTranslation } from '@/stores/language';
import type { SeriesProgressEntry } from '@/stores/series-progress';
import { useSeriesProgress } from '@/stores/series-progress';
import { useVideoInteractions } from '@/stores/video-interactions';
import type { DiscoverSeriesCard } from '@/types/discover';
import type { Video } from '@/types/video';

/** Fixed poster width for the horizontally-scrolling Continue Watching rail. */
const HISTORY_POSTER_WIDTH = 108;
const HISTORY_TITLE_MIN_HEIGHT = 32;

export default function SavedScreen() {
  const { t } = useTranslation();
  const { savedVideoIds, toggleSave } = useVideoInteractions();
  const { videos, seriesCoverUrlById, seriesEpisodeCountById } = useVideoCatalog();
  const { listProgress } = useSeriesProgress();
  const grid = useDiscoverGrid();

  const savedVideos = useMemo(
    () => getSavedVideos(videos, savedVideoIds),
    [videos, savedVideoIds]
  );

  // One representative video per series (for title/category/artwork), so
  // Continue Watching - which only has a `seriesId` and a last-watched
  // episode NUMBER from `WatchProgress` - can still render a real poster
  // card instead of a bare id.
  const videoBySeriesId = useMemo(() => {
    const map = new Map<string, Video>();

    for (const video of videos) {
      if (!map.has(video.seriesId)) {
        map.set(video.seriesId, video);
      }
    }

    return map;
  }, [videos]);

  const historyEntries = useMemo(() => {
    return listProgress()
      .map((entry) => {
        const video = videoBySeriesId.get(entry.seriesId);

        return video ? { entry, video } : null;
      })
      .filter((item): item is { entry: SeriesProgressEntry; video: Video } => item !== null);
  }, [listProgress, videoBySeriesId]);

  const handleSelect = useCallback((seriesId: string) => {
    router.push({ pathname: '/series/[id]', params: { id: seriesId } });
  }, []);

  const hasSaved = savedVideos.length > 0;
  const hasHistory = historyEntries.length > 0;

  if (!hasSaved && !hasHistory) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.title}>{t('saved.title')}</Text>
        <View style={styles.emptyState}>
          <View style={styles.emptyIconCircle}>
            {Platform.OS === 'ios' ? (
              <SymbolView name="bookmark" size={26} tintColor={Palette.textMuted} />
            ) : (
              <MaterialIcons name="bookmark-border" size={26} color={Palette.textMuted} />
            )}
          </View>
          <Text style={styles.emptyTitle}>{t('saved.empty')}</Text>
          <Text style={styles.description}>
            {t('saved.emptyBlurb')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/')}
            style={({ pressed }) => [styles.exploreButton, pressed && styles.buttonPressed]}>
            <Text style={styles.exploreButtonText}>{t('saved.browseHome')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const listHeader = (
    <View>
      <View style={styles.headerRow}>
        <Text style={styles.title}>{t('saved.title')}</Text>
      </View>
      {hasHistory ? (
        <View style={styles.historySection}>
          {/* Reuses the series detail screen's own "Continue Watching"
              copy (`series.continueWatching`) rather than a second string
              for the same concept. */}
          <Text style={styles.sectionTitle}>{t('series.continueWatching')}</Text>
          <FlatList
            contentContainerStyle={styles.historyListContent}
            data={historyEntries}
            horizontal
            keyExtractor={(item) => item.entry.seriesId}
            renderItem={({ item }) => (
              <SeriesPosterCard
                coverUrl={seriesCoverUrlById.get(item.entry.seriesId)}
                currentEpisodeNumber={item.entry.lastWatchedEpisodeNumber}
                episodeCount={seriesEpisodeCountById.get(item.entry.seriesId)}
                onSelect={handleSelect}
                titleMinHeight={HISTORY_TITLE_MIN_HEIGHT}
                video={item.video}
                width={HISTORY_POSTER_WIDTH}
              />
            )}
            showsHorizontalScrollIndicator={false}
          />
        </View>
      ) : null}
      <View style={styles.savedHeaderRow}>
        <Text style={styles.sectionTitle}>{t('saved.savedSectionTitle')}</Text>
        <Text style={styles.savedCount}>{t('saved.videoCount', { count: savedVideos.length })}</Text>
      </View>
      {hasSaved ? null : <Text style={styles.noneSavedText}>{t('saved.noneSaved')}</Text>}
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        // FlatList cannot change `numColumns` in place (e.g. on rotation),
        // so the grid remounts when the resolved column count changes -
        // same pattern DiscoverPosterGrid uses.
        key={`saved-grid-${grid.columns}`}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={styles.listContent}
        data={savedVideos}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={listHeader}
        numColumns={grid.columns}
        renderItem={({ item }) => (
          <SeriesPosterCard
            coverUrl={seriesCoverUrlById.get(item.seriesId)}
            currentEpisodeNumber={item.episodeNumber}
            episodeCount={seriesEpisodeCountById.get(item.seriesId)}
            onSelect={handleSelect}
            onUnsave={() => {
              toggleSave(item.id);
            }}
            titleMinHeight={grid.titleMinHeight}
            video={item}
            width={grid.posterWidth}
          />
        )}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

type SeriesPosterCardProps = {
  readonly video: Video;
  /** The episode number to show in "Ep. N/total" - the saved episode for
   * the Saved grid, the last-watched episode for Continue Watching. */
  readonly currentEpisodeNumber: number;
  readonly coverUrl?: string;
  readonly episodeCount?: number;
  readonly width: number;
  readonly titleMinHeight: number;
  readonly onSelect: (seriesId: string) => void;
  /** Only the Saved grid can unsave; Continue Watching renders no badge. */
  readonly onUnsave?: () => void;
};

export function SeriesPosterCard({
  video,
  currentEpisodeNumber,
  coverUrl,
  episodeCount,
  width,
  titleMinHeight,
  onSelect,
  onUnsave,
}: SeriesPosterCardProps) {
  const { t } = useTranslation();

  // Reuses the same poster surface Discover renders (artwork, badges, the
  // branded fallback) instead of a second copy of that logic here.
  const card: DiscoverSeriesCard = useMemo(
    () => ({
      seriesId: video.seriesId,
      title: video.title,
      // Same fallback order as the feed card (VISUAL-1): the episode's own
      // still first, then the series cover, since production leaves every
      // episode thumbnailUrl empty today.
      posterUrl: (video.thumbnailUrl || coverUrl) ?? null,
      category: video.category,
      episodeCount: episodeCount ?? 0,
      likeCount: 0,
      hasPremiumEpisodes: video.accessTier === 'premium',
      badges: [],
    }),
    [video, coverUrl, episodeCount]
  );

  const handleSelect = useCallback(() => onSelect(video.seriesId), [onSelect, video.seriesId]);
  // Falls back to the current episode's own number when the series total
  // has not loaded yet (or the series was never found), so the line never
  // reads "Ep. 3/0".
  const totalEpisodes = episodeCount && episodeCount > 0 ? episodeCount : currentEpisodeNumber;

  return (
    <View style={{ width }}>
      <Pressable accessibilityRole="button" onPress={handleSelect} style={styles.posterWrap}>
        <DiscoverPoster card={card} variant="grid" />
        {onUnsave ? (
          <Pressable
            accessibilityLabel={t('saved.unsave')}
            accessibilityRole="button"
            hitSlop={10}
            onPress={onUnsave}
            style={({ pressed }) => [styles.unsaveBadge, pressed && styles.buttonPressed]}>
            {Platform.OS === 'ios' ? (
              <SymbolView name="bookmark.fill" size={14} tintColor={Palette.primary} />
            ) : (
              <Ionicons name="bookmark" size={14} color={Palette.primary} />
            )}
          </Pressable>
        ) : null}
      </Pressable>
      <Pressable accessibilityRole="button" onPress={handleSelect}>
        <Text
          ellipsizeMode="tail"
          numberOfLines={POSTER_TITLE_MAX_LINES}
          style={[styles.posterTitle, { minHeight: titleMinHeight }]}>
          {video.title}
        </Text>
        <Text ellipsizeMode="tail" numberOfLines={1} style={styles.posterMeta}>
          {t('saved.episodeProgress', { current: currentEpisodeNumber, total: totalEpisodes })}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Palette.background,
  },
  emptyContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 70,
    backgroundColor: Palette.background,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    paddingTop: 70,
  },
  title: {
    fontSize: 26,
    fontFamily: FontFamily.extraBold,
    color: Palette.text,
  },
  savedCount: {
    fontSize: 12.5,
    fontFamily: FontFamily.semiBold,
    color: Palette.textMuted,
  },
  description: {
    fontSize: 13,
    lineHeight: 21,
    fontFamily: FontFamily.regular,
    color: Palette.textSecondary,
    textAlign: 'center',
    maxWidth: 230,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingBottom: 96,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: Radius.pill,
    backgroundColor: Palette.surface,
    borderWidth: 1,
    borderColor: Palette.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontFamily: FontFamily.extraBold,
    color: Palette.text,
    marginTop: 4,
  },
  exploreButton: {
    marginTop: 6,
    height: 46,
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: Palette.primary,
  },
  exploreButtonText: {
    fontSize: 13.5,
    fontFamily: FontFamily.bold,
    color: Palette.text,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: FontFamily.extraBold,
    color: Palette.text,
  },
  historySection: {
    marginTop: 18,
    gap: 10,
  },
  historyListContent: {
    gap: 10,
  },
  savedHeaderRow: {
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  noneSavedText: {
    marginTop: 8,
    fontSize: 12.5,
    fontFamily: FontFamily.medium,
    color: Palette.textMuted,
  },
  listContent: {
    gap: DISCOVER_GRID_GAP + 6,
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 110,
  },
  gridRow: {
    gap: DISCOVER_GRID_GAP,
  },
  posterWrap: {
    position: 'relative',
  },
  unsaveBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 24,
    height: 24,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(13, 13, 15, 0.82)',
  },
  posterTitle: {
    marginTop: 7,
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: FontFamily.bold,
    color: Palette.text,
  },
  posterMeta: {
    marginTop: 2,
    fontSize: 10.5,
    fontFamily: FontFamily.medium,
    color: Palette.textMuted,
  },
  buttonPressed: {
    opacity: 0.7,
  },
});
