import Parser from "rss-parser";
const parser = new Parser();

export async function fetchRssFeed(url, sinceISO) {
  const feed = await parser.parseURL(url);
  const cutoff = sinceISO ? new Date(sinceISO).getTime() : null;

  return (feed.items || [])
    .map(i => ({
      url: i.link,
      title: i.title || "",
      publishedAt: i.isoDate ? new Date(i.isoDate) : new Date(),
      summary: i.contentSnippet || i.content || ""
    }))
    .filter(i => !cutoff || i.publishedAt.getTime() >= cutoff);
}
