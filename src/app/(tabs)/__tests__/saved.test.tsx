import { render, fireEvent } from '@testing-library/react-native';
import { router } from 'expo-router';

import SavedScreen, { SeriesPosterCard } from '@/app/(tabs)/saved';
import { useVideoCatalog } from '@/features/videos/video-catalog-provider';
import { useSeriesProgress } from '@/stores/series-progress';
import { useVideoInteractions } from '@/stores/video-interactions';
import type { Video } from '@/types/video';

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

// saved.tsx imports formatLikeCount from drama-feed-item.tsx, which imports
// expo-video; expo-video's native module isn't available under Jest, so it
// is stubbed here even though this test never renders DramaFeedItem itself.
jest.mock('expo-video', () => ({
  useVideoPlayer: jest.fn(),
  VideoView: 'VideoView',
}));

jest.mock('@/features/videos/video-catalog-provider', () => ({
  useVideoCatalog: jest.fn(),
}));
jest.mock('@/stores/video-interactions', () => ({
  useVideoInteractions: jest.fn(),
}));
jest.mock('@/stores/series-progress', () => ({
  useSeriesProgress: jest.fn(),
}));

const mockedUseVideoCatalog = useVideoCatalog as jest.MockedFunction<typeof useVideoCatalog>;
const mockedUseVideoInteractions = useVideoInteractions as jest.MockedFunction<
  typeof useVideoInteractions
>;
const mockedUseSeriesProgress = useSeriesProgress as jest.MockedFunction<typeof useSeriesProgress>;

function buildVideo(overrides: Partial<Video> = {}): Video {
  return {
    id: 'video-1',
    seriesId: 'series-ceo-dingin',
    storageKey: 'key',
    playbackUrl: 'https://media.example.com/video-1.mp4',
    thumbnailUrl: 'https://cdn.example.com/video-1.jpg',
    title: 'Kontrak Cinta CEO Dingin',
    episodeNumber: 1,
    channelName: 'Mandarin Drama ID',
    category: 'CEO',
    sourceLanguage: 'Mandarin',
    hasEmbeddedIndonesianSubtitle: true,
    processingStatus: 'completed',
    caption: 'Pertemuan pertama yang mengubah hidup Lin Yue.',
    likeCount: 12800,
    isSaved: true,
    // Real content by default; a case that needs a fixture says so.
    contentKind: 'drama',
    accessTier: 'free',
    ...overrides,
  };
}

const CARD_DEFAULTS = {
  episodeCount: 10,
  titleMinHeight: 32,
  width: 110,
};

describe('SeriesPosterCard', () => {
  it('navigates to the series detail screen when the poster or title is pressed', async () => {
    const video = buildVideo();
    const onSelect = jest.fn();
    const { getByText } = await render(
      <SeriesPosterCard
        {...CARD_DEFAULTS}
        currentEpisodeNumber={video.episodeNumber}
        onSelect={onSelect}
        onUnsave={jest.fn()}
        video={video}
      />
    );

    fireEvent.press(getByText(video.title));

    expect(onSelect).toHaveBeenCalledWith('series-ceo-dingin');
    expect(router.push).not.toHaveBeenCalled();
  });

  it('does not navigate when the unsave badge is pressed', async () => {
    const video = buildVideo();
    const onSelect = jest.fn();
    const onUnsave = jest.fn();
    const { getByLabelText } = await render(
      <SeriesPosterCard
        {...CARD_DEFAULTS}
        currentEpisodeNumber={video.episodeNumber}
        onSelect={onSelect}
        onUnsave={onUnsave}
        video={video}
      />
    );

    fireEvent.press(getByLabelText('Unsave'));

    expect(onUnsave).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('renders no unsave badge when onUnsave is omitted (Continue Watching cards)', async () => {
    const video = buildVideo();
    const { queryByLabelText } = await render(
      <SeriesPosterCard
        {...CARD_DEFAULTS}
        currentEpisodeNumber={video.episodeNumber}
        onSelect={jest.fn()}
        video={video}
      />
    );

    expect(queryByLabelText('Unsave')).toBeNull();
  });

  it('shows the given episode position against the series total', async () => {
    const video = buildVideo({ episodeNumber: 1 });
    const { getByText } = await render(
      <SeriesPosterCard
        {...CARD_DEFAULTS}
        currentEpisodeNumber={3}
        episodeCount={10}
        onSelect={jest.fn()}
        onUnsave={jest.fn()}
        video={video}
      />
    );

    expect(getByText('Ep. 3/10')).toBeTruthy();
  });

  it('falls back to the current episode number when the series total is not known yet', async () => {
    const video = buildVideo({ episodeNumber: 1 });
    const { getByText } = await render(
      <SeriesPosterCard
        {...CARD_DEFAULTS}
        currentEpisodeNumber={3}
        episodeCount={undefined}
        onSelect={jest.fn()}
        onUnsave={jest.fn()}
        video={video}
      />
    );

    expect(getByText('Ep. 3/3')).toBeTruthy();
  });
});

describe('SavedScreen', () => {
  const savedVideo = buildVideo({
    id: 'video-saved',
    seriesId: 'series-saved',
    title: 'Kontrak Cinta CEO Dingin',
  });
  const historyVideo = buildVideo({
    id: 'video-history-1',
    seriesId: 'series-history',
    title: 'Balas Dendam Sang Pewaris',
    episodeNumber: 1,
  });

  function mockHooks({
    videos = [],
    savedVideoIds = [],
    historyEntries = [],
  }: {
    videos?: readonly Video[];
    savedVideoIds?: readonly string[];
    historyEntries?: readonly {
      readonly seriesId: string;
      readonly lastWatchedVideoId: string;
      readonly lastWatchedEpisodeNumber: number;
      readonly positionSeconds: number;
      readonly updatedAt: string;
    }[];
  }) {
    mockedUseVideoCatalog.mockReturnValue({
      videos,
      seriesCoverUrlById: new Map(),
      seriesEpisodeCountById: new Map(),
      isLoading: false,
      error: null,
      refresh: jest.fn(),
    } as ReturnType<typeof useVideoCatalog>);
    mockedUseVideoInteractions.mockReturnValue({
      savedVideoIds,
      toggleSave: jest.fn(),
    } as unknown as ReturnType<typeof useVideoInteractions>);
    mockedUseSeriesProgress.mockReturnValue({
      listProgress: () => historyEntries,
    } as unknown as ReturnType<typeof useSeriesProgress>);
  }

  it('shows the full empty state when there is nothing saved and no watch history', async () => {
    mockHooks({});

    const { getByText, queryByText } = await render(<SavedScreen />);

    expect(getByText('Belum ada video tersimpan')).toBeTruthy();
    expect(queryByText('Lanjutkan Menonton')).toBeNull();
  });

  it('renders Continue Watching from progress entries joined against the catalog', async () => {
    mockHooks({
      videos: [historyVideo],
      historyEntries: [
        {
          seriesId: 'series-history',
          lastWatchedVideoId: historyVideo.id,
          lastWatchedEpisodeNumber: 2,
          positionSeconds: 30,
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const { getByText } = await render(<SavedScreen />);

    expect(getByText('Lanjutkan Menonton')).toBeTruthy();
    expect(getByText(historyVideo.title)).toBeTruthy();
    // lastWatchedEpisodeNumber (2), not the fixture's own episodeNumber (1).
    expect(getByText('Ep. 2/2')).toBeTruthy();
    expect(getByText('Belum ada video disimpan.')).toBeTruthy();
  });

  it('renders the Saved grid independently of Continue Watching', async () => {
    mockHooks({
      videos: [savedVideo],
      savedVideoIds: [savedVideo.id],
    });

    const { getByText, queryByText } = await render(<SavedScreen />);

    expect(queryByText('Lanjutkan Menonton')).toBeNull();
    expect(getByText(savedVideo.title)).toBeTruthy();
    expect(getByText('1 video')).toBeTruthy();
  });
});
