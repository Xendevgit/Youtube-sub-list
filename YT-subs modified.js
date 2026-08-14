// ==UserScript==
// @name         YT subs - modified
// @namespace    marty-listview
// @version      1.5
// @description  Horizontal list with thumbnails and inline descriptions. Subs feed only.
// @match        https://www.youtube.com/*
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    const THUMB_WIDTH = 350;
    const TITLE_FONT_SIZE = '1.8rem';
    const BATCH_SIZE = 5;
    const BATCH_DELAY_MS = 3000;
    const INITIAL_DELAY_MS = 1000;

    const HIDDEN_SECTION_TITLES = ['shorts', 'most relevant'];

    const css = `
/* One card per row */
ytd-rich-grid-renderer #contents { display: block !important; }

ytd-rich-item-renderer {
    display: block !important;
    width: 100% !important;
    padding: 12px 0 !important;
    border-bottom: 1px solid var(--yt-spec-10-percent-layer) !important;
    box-sizing: border-box !important;
}

/* The inner host div — make it a horizontal flex row */
.ytLockupViewModelHost {
    display: flex !important;
    flex-direction: row !important;
    align-items: flex-start !important;
    gap: 16px !important;
    width: 100% !important;
    overflow: hidden !important;
    box-sizing: border-box !important;
}

/* Thumbnail anchor — fixed width, no grow/shrink */
a.ytLockupViewModelContentImage {
    flex: 0 0 ${THUMB_WIDTH}px !important;
    width: ${THUMB_WIDTH}px !important;
    max-width: ${THUMB_WIDTH}px !important;
    overflow: hidden !important;
    border-radius: 6px !important;
    display: block !important;
}

/* Thumbnail image inside */
a.ytLockupViewModelContentImage img {
    display: block !important;
    width: 100% !important;
    height: auto !important;
    object-fit: cover !important;
}

/* Metadata column — takes remaining space */
.ytLockupViewModelMetadata {
    flex: 1 1 0 !important;
    min-width: 0 !important;
    display: flex !important;
    flex-direction: column !important;
    overflow: hidden !important;
}

/* Title */
.ytLockupMetadataViewModelHeadingReset {
    margin: 0 0 6px 0 !important;
}
.ytLockupMetadataViewModelTitle {
    font-size: ${TITLE_FONT_SIZE} !important;
    font-weight: 600 !important;
    line-height: 1.3 !important;
    white-space: normal !important;
    display: block !important;
}
.ytLockupMetadataViewModelTitle span {
    white-space: normal !important;
}

/* Channel / views / date metadata rows */
.ytLockupMetadataViewModelMetadata {
    display: block !important;
}

/* Three dots menu — push away from scrollbar */
.ytLockupMetadataViewModelMenuButton {
    margin-right: 24px !important;
}

/* Hide "All Subscriptions" chip bar */
ytd-feed-filter-chip-bar-renderer {
    display: none !important;
}

/* Description text */
.marty-desc {
    font-size: 1.2rem !important;
    color: var(--yt-spec-text-secondary) !important;
    line-height: 1.45 !important;
    white-space: normal !important;
    margin-top: 6px !important;
}
`;

    const style = document.createElement('style');
    style.id = "marty-list-layout-style";
    style.textContent = css;

    let enhancing = false;

    function isLivestream(lockup) {
        const badge = lockup.querySelector('.ytThumbnailBadgeViewModelHost');
        return badge?.innerText?.trim().toUpperCase() === 'LIVE';
    }

    async function fetchDescription(videoId) {
        try {
            const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, { credentials: 'same-origin' });
            const html = await res.text();
            const match = html.match(/ytInitialPlayerResponse\s*=\s*(\{.*?\});/s);
            if (!match) return '';
            const json = JSON.parse(match[1]);
            const desc = json?.videoDetails?.shortDescription || '';
            const sentences = desc.match(/[^.!?]+[.!?]+/g) || [];
            return sentences.slice(0, 2).join(' ').trim();
        } catch { return ''; }
    }

    async function enhanceDescriptions() {
        if (!window.location.href.includes('/feed/subscriptions')) return;
        if (enhancing) return;
        enhancing = true;
        const items = [...document.querySelectorAll('ytd-rich-item-renderer yt-lockup-view-model')]
            .filter(lockup => !lockup.dataset.martyDone && !isLivestream(lockup));
        if (!items.length) { enhancing = false; return; }

        for (let i = 0; i < items.length; i += BATCH_SIZE) {
            const batch = items.slice(i, i + BATCH_SIZE);

            await Promise.all(batch.map(async lockup => {
                const thumbLink = lockup.querySelector('a.ytLockupViewModelContentImage');
                if (!thumbLink) return;
                const videoId = new URL(thumbLink.getAttribute('href'), location.origin).searchParams.get('v');
                if (!videoId) return;
                const metaContainer = lockup.querySelector('.ytLockupMetadataViewModelTextContainer');
                if (!metaContainer) return;

                lockup.dataset.martyDone = '1';
                const descDiv = document.createElement('div');
                descDiv.className = 'marty-desc';
                descDiv.textContent = '…';
                metaContainer.appendChild(descDiv);

                const desc = await fetchDescription(videoId);
                descDiv.textContent = desc;
            }));

            if (i + BATCH_SIZE < items.length) {
                await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
            }
        }
        enhancing = false;
    }

    let sectionObserver = null;

    function hideSections() {
        if (!window.location.href.includes('/feed/subscriptions')) return;
        document.querySelectorAll('ytd-rich-section-renderer, ytd-shelf-renderer').forEach(el => {
            const title = el.querySelector('#title, h2, span')?.innerText?.trim()?.toLowerCase() || '';
            if (HIDDEN_SECTION_TITLES.some(t => title.includes(t))) {
                el.style.setProperty('display', 'none', 'important');
            }
        });
    }

    function startSectionObserver() {
        if (sectionObserver) sectionObserver.disconnect();
        sectionObserver = new MutationObserver(hideSections);
        sectionObserver.observe(document.body, { childList: true, subtree: true });
    }

    function stopSectionObserver() {
        if (sectionObserver) {
            sectionObserver.disconnect();
            sectionObserver = null;
        }
    }

    function init() {
        if (window.location.href.includes('/feed/subscriptions')) {
            if (!document.getElementById("marty-list-layout-style")) {
                document.documentElement.appendChild(style);
            }
            setTimeout(enhanceDescriptions, INITIAL_DELAY_MS);
            hideSections();
            startSectionObserver();
        } else {
            stopSectionObserver();
            const existingStyle = document.getElementById("marty-list-layout-style");
            if (existingStyle) existingStyle.remove();
        }
    }

    window.addEventListener('yt-navigate-finish', init);
    window.addEventListener('load', init);
})();