# Browser Fixes & Page Optimization

This update focuses on browser stability, media decode load, proxy routing, and browsing-history controls.

## Changes

- Route `pornhub.com` and its subdomains through Scramjet instead of the default HitBoy engine. Site availability can still depend on the remote site's policies, network, and proxy compatibility.
- Add **Clear browsing history** to the browser's history menu, including when the history list is empty. It clears the local Web-OS history list without deleting cookies or website logins.
- Make YouTube playback user-initiated rather than autoplaying immediately after lookup.
- Use metadata-first video loading and defer loading the separate audio stream until playback is requested.
- Prefer a 480p H.264 MP4 stream where available, with 720p as the next fallback, to reduce GPU decoding and memory pressure.
- Add retry, YouTube page, and external-open recovery actions when video lookup or playback fails.
- Guard the separate audio/video synchronization against unavailable metadata and invalid seek operations.

## Troubleshooting

1. Refresh Web-OS after the update is deployed.
2. Open Browser > history icon > **Clear browsing history** to remove the local visited-page list.
3. For YouTube, wait for the video title/quality to appear, then press Play. If a stream fails, use the recovery buttons.
4. For Pornhub, the browser now selects Scramjet automatically. If the site still refuses to load, check Proxy settings, try opening the page directly, and remember that a proxy cannot override site, ISP, regional, or account restrictions.

## Scope and limitations

- Clearing history does not clear cookies, cache, downloads, or site storage.
- The YouTube helper depends on third-party Invidious instances; if those instances are down or a video is unavailable, the fallback actions are shown.
- The 480p preference is a resource-saving choice, not a guarantee that every video has a 480p rendition.
