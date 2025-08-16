
import RSSParser from 'rss-parser';
import { addonBuilder, getInterface } from 'stremio-addon-sdk';

const parser = new RSSParser();

// Official YouTube channel IDs
const CHANNELS = [
  { id: 'UCEeEQxm6qc_qaTE7qTV5aLQ', name: 'HUM TV' },
  { id: 'UC4JCksJF76g_MdzPVBJoC3Q', name: 'ARY Digital' },
  { id: 'UCe9JSDmyqNgA_l2BzGHq1Ug', name: 'Har Pal Geo' }
];

const MANIFEST = {
  id: 'com.yt.pakdramas',
  version: '1.0.0',
  name: 'Pakistani Dramas (YouTube)',
  description: 'Lists episodes from HUM TV, ARY Digital & Har Pal Geo official YouTube channels.',
  resources: ['catalog', 'stream', 'meta'],
  types: ['tv'],
  catalogs: [
    {
      type: 'tv',
      id: 'pak-dramas-latest',
      name: 'Pakistani Dramas — Latest',
      extra: [{ name: 'search', isRequired: false }]
    }
  ],
  idPrefixes: ['yt:']
};

async function fetchChannelFeed(channelId) {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
  const xmlResp = await fetch(url);
  const xml = await xmlResp.text();
  const feed = await parser.parseString(xml);
  return feed.items.map((item) => {
    const match = item.link && item.link.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    const videoId = match ? match[1] : null;
    return {
      channelTitle: feed.title,
      title: item.title,
      link: item.link,
      videoId,
      pubDate: item.isoDate || item.pubDate,
      thumbnail: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null,
      description: item.contentSnippet || ''
    };
  }).filter(x => x.videoId);
}

async function getCombinedFeed(limit = 100) {
  const lists = await Promise.all(CHANNELS.map(c => fetchChannelFeed(c.id).catch(() => [])));
  const merged = lists.flat();
  merged.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));
  return merged.slice(0, limit);
}

const builder = new addonBuilder(MANIFEST);

// Catalog handler
builder.defineCatalogHandler(async (args) => {
  const { search = '' } = args.extra || {};
  const items = await getCombinedFeed(100);
  const metas = items
    .filter(it => (search ? it.title.toLowerCase().includes(search.toLowerCase()) : true))
    .map(it => ({
      id: `yt:${it.videoId}`,
      type: 'tv',
      name: it.title,
      poster: it.thumbnail,
      posterShape: 'landscape',
      description: `${it.channelTitle} — ${new Date(it.pubDate).toDateString()}`
    }));
  return { metas, cacheMaxAge: 1800 };
});

// Meta handler
builder.defineMetaHandler(async (args) => {
  const videoId = args.id.replace('yt:', '');
  const meta = {
    id: `yt:${videoId}`,
    type: 'tv',
    name: 'YouTube Episode',
    description: 'Episode from an official Pakistani drama YouTube channel',
    videos: [
      {
        id: `yt:${videoId}`,
        title: 'Episode',
        season: 1,
        episode: 1,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      }
    ],
    poster: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    background: `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
  };
  return { meta, cacheMaxAge: 1800 };
});

// Stream handler - open on YouTube
builder.defineStreamHandler(async (args) => {
  const videoId = args.id.replace('yt:', '');
  const streams = [
    { title: 'Watch on YouTube', url: `https://www.youtube.com/watch?v=${videoId}` }
  ];
  return { streams, cacheMaxAge: 1800 };
});

const addonInterface = getInterface(builder);

// Vercel serverless handler
export default async function handler(req, res) {
  return addonInterface(req, res);
}
