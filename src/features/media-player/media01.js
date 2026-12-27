import {
    buildChaptersForDuration,
    buildMediaTimestampLabel,
    clampNumber,
    computeBufferedPercentForSegment,
    computeScrubPreviewLeft,
    formatSkipDelta,
    resolveActiveChapterIndex,
} from "./media-player-utils";

export function media01(scope = document) {
    const roots = scope.matches?.("[data-media-01-player]")
        ? [scope]
        : [...scope.querySelectorAll("[data-media-01-player]")];
    const cleanups = media01.cleanups || (media01.cleanups = new WeakMap());
    const triggerScope = scope === document ? document : scope.ownerDocument || document;

    roots.forEach((root, rootIndex) => {
        cleanups.get(root)?.();

        const playerId = root.getAttribute("data-media-01-player") || "";
        const isInline =
            root.hasAttribute("data-media-inline") ||
            root.classList.contains("media-01--inline");
        const openButtons = [...triggerScope.querySelectorAll("[data-media-01-open]")].filter(
            (button) => button.getAttribute("data-media-01-open") === playerId,
        );
        const modal = root.matches("[data-media-modal]")
            ? root
            : root.querySelector("[data-media-modal]");
        const shell = root.querySelector("[data-media-shell]");
        const stage = root.querySelector("[data-media-stage]");
        const video = root.querySelector("[data-media-video]");
        const previewVideo = root.querySelector("[data-media-preview-video]");
        const playButton = root.querySelector("[data-media-play]");
        const rewindButton = root.querySelector("[data-media-rewind]");
        const forwardButton = root.querySelector("[data-media-forward]");
        const muteButton = root.querySelector("[data-media-mute]");
        const volumeInput = root.querySelector("[data-media-volume]");
        const speedRoot = root.querySelector("[data-media-speed]");
        const speedButton = root.querySelector("[data-media-speed-toggle]");
        const speedMenu = root.querySelector("[data-media-speed-menu]");
        const speedLabel = root.querySelector("[data-media-speed-label]");
        const speedOptions = [...root.querySelectorAll("[data-media-speed-option]")];
        const loopButton = root.querySelector("[data-media-loop-toggle]");
        const pipButton = root.querySelector("[data-media-pip]");
        const fullscreenButton = root.querySelector("[data-media-fullscreen]");
        const centerButton = root.querySelector("[data-media-center-toggle]");
        const currentTimeNode = root.querySelector("[data-media-current]");
        const durationNode = root.querySelector("[data-media-duration]");
        const timeline = root.querySelector("[data-media-timeline]");
        const chapterTrack = root.querySelector("[data-media-chapter-track]");
        const scrubber = root.querySelector("[data-media-scrubber]");
        const previewCard = root.querySelector("[data-media-preview-card]");
        const previewTimeNode = root.querySelector("[data-media-preview-time]");
        const previewTitleNode = root.querySelector("[data-media-preview-title]");
        const activeChapterNode = root.querySelector("[data-media-active-chapter]");
        const chaptersWrap = root.querySelector("[data-media-chapters-wrap]");
        const chaptersToggle = root.querySelector("[data-media-chapters-toggle]");
        const chaptersMenu = root.querySelector("[data-media-chapters-menu]");
        const chaptersList = root.querySelector("[data-media-chapters-list]");
        const chapterCountNode = root.querySelector("[data-media-chapter-count]");
        const hudNode = root.querySelector("[data-media-hud]");
        const closeButtons = [...root.querySelectorAll("[data-media-close]")];
        const playPath = root.querySelector("[data-media-play-path]");
        const roundFilter = root.querySelector("[data-media-round-filter]");
        const pulse = root.querySelector("[data-media-pulse]");

        if (
            !modal ||
            !shell ||
            !stage ||
            !video ||
            !previewVideo ||
            !playButton ||
            !muteButton ||
            !volumeInput ||
            !speedRoot ||
            !speedButton ||
            !speedMenu ||
            !speedLabel ||
            !speedOptions.length ||
            !pipButton ||
            !fullscreenButton ||
            !centerButton ||
            !timeline ||
            !chapterTrack ||
            !scrubber ||
            !pulse
        ) {
            return;
        }

        const controller = new AbortController();
        const { signal } = controller;
        let activeBeforeOpen = null;
        let closeTimer = 0;
        let closeRevealTimer = 0;
        let chromeTimer = 0;
        let hudTimer = 0;
        let singleClickTimer = 0;
        let previewFrame = 0;
        let isPointerOverStage = false;
        let isDragging = false;
        let activePointerId = null;
        let pendingScrubTime = null;
        let resumeAfterScrub = false;
        let lastPointerWasTouch = false;
        let touchStageHadChrome = false;
        let lastCenterTouchToggle = 0;
        let lastVolume = Number(volumeInput.value) || 1;
        let chapters = [];
        let segmentParts = [];
        let chapterButtons = [];
        let playIconFrame = 0;
        let playIconProgress = 0;
        let playIconTarget = null;
        let isMediaLoaded = false;
        let didApplyInitialTime = false;
        let currentSpeed = parseSpeed(video.getAttribute("data-default-speed")) || 1;
        const volumeClasses = ["is-volume-low", "is-volume-mid", "is-volume-high"];

        const playIconShapes = {
            play: [
                [
                    [11, 10],
                    [18, 13.74],
                    [18, 22.28],
                    [11, 26],
                ],
                [
                    [18, 13.74],
                    [26, 18],
                    [26, 18],
                    [18, 22.28],
                ],
            ],
            pause: [
                [
                    [11, 10],
                    [17, 10],
                    [17, 26],
                    [11, 26],
                ],
                [
                    [20, 10],
                    [26, 10],
                    [26, 26],
                    [20, 26],
                ],
            ],
        };

        if (roundFilter && playPath) {
            const safeId = (playerId || `player-${rootIndex}`).replace(/[^a-zA-Z0-9_-]/g, "-");
            const filterId = `media-01-round-icon-${safeId}`;
            roundFilter.id = filterId;
            playPath.setAttribute("filter", `url(#${filterId})`);
        }

        previewVideo.muted = true;
        previewVideo.playsInline = true;

        function shouldUseIosSource() {
            return (
                /iPad|iPhone|iPod/.test(navigator.userAgent) ||
                (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
            );
        }

        function getMediaSource(media) {
            const source = media.getAttribute("data-src");
            const iosSource = media.getAttribute("data-ios-src");
            return shouldUseIosSource() && iosSource ? iosSource : source;
        }

        function loadMedia() {
            if (isMediaLoaded) return;
            isMediaLoaded = true;

            [
                [video, "auto"],
                [previewVideo, "metadata"],
            ].forEach(([media, preload]) => {
                const source = getMediaSource(media);
                if (source && !media.getAttribute("src")) {
                    media.setAttribute("src", source);
                }
                media.preload = preload;
                if (source || media.getAttribute("src")) {
                    media.load();
                }
            });

            setPlaybackSpeed(currentSpeed, { includeDefault: true });
        }

        function getDuration() {
            return Number.isFinite(video.duration) ? video.duration : 0;
        }

        function getBufferedRanges() {
            const out = [];
            const buf = video.buffered;
            if (!buf) return out;
            for (let i = 0; i < buf.length; i += 1) {
                out.push({ start: buf.start(i), end: buf.end(i) });
            }
            return out;
        }

        function parseSpeed(value) {
            const speed = Number(value);
            return Number.isFinite(speed) && speed > 0 ? speed : null;
        }

        function formatSpeed(value) {
            return `${Number(value.toFixed(2))}x`;
        }

        function setPlaybackSpeed(speed, { includeDefault = false } = {}) {
            try {
                if (includeDefault) {
                    video.defaultPlaybackRate = speed;
                }
                video.preservesPitch = true;
                video.webkitPreservesPitch = true;
            } catch {
                // Ignore unsupported media properties.
            }
            video.playbackRate = speed;
        }

        function isVideoPlaying() {
            return !video.paused && !video.ended;
        }

        function isTouchInteraction(event = null) {
            return event?.pointerType === "touch" || lastPointerWasTouch;
        }

        function showHud(label) {
            if (!hudNode) return;
            clearTimeout(hudTimer);
            hudNode.textContent = label;
            hudNode.classList.remove("is-visible");
            void hudNode.offsetWidth;
            hudNode.classList.add("is-visible");
            hudTimer = setTimeout(() => {
                hudNode.classList.remove("is-visible");
            }, 950);
        }

        function closeChaptersMenu() {
            if (!chaptersMenu || !chaptersToggle) return;
            chaptersMenu.hidden = true;
            chaptersToggle.setAttribute("aria-expanded", "false");
        }

        function openChaptersMenu() {
            if (!chaptersMenu || !chaptersToggle) return;
            closeSpeedMenu();
            chaptersMenu.hidden = false;
            chaptersToggle.setAttribute("aria-expanded", "true");
            showChrome(false);
        }

        function toggleChaptersMenu() {
            if (!chaptersMenu) return;
            if (chaptersMenu.hidden) openChaptersMenu();
            else closeChaptersMenu();
        }

        function hideChrome({ allowInside = false, clearPreview = false } = {}) {
            if (clearPreview) {
                root.classList.remove("has-preview");
            }

            if (
                isDragging ||
                !isVideoPlaying() ||
                (!allowInside && isPointerOverStage) ||
                !speedMenu.hidden ||
                (chaptersMenu && !chaptersMenu.hidden) ||
                root.classList.contains("has-preview")
            ) {
                return;
            }

            root.classList.remove("is-chrome-visible");
        }

        function scheduleChromeHide(delay = 0, options = {}) {
            clearTimeout(chromeTimer);
            if (delay <= 0) {
                hideChrome(options);
                return;
            }
            chromeTimer = setTimeout(() => hideChrome(options), delay);
        }

        function showChrome(shouldAutoHide = false) {
            clearTimeout(chromeTimer);
            if (modal.hidden || root.classList.contains("is-closing")) return;
            root.classList.add("is-chrome-visible");

            if (shouldAutoHide && isVideoPlaying()) {
                scheduleChromeHide(3400, {
                    allowInside: true,
                    clearPreview: true,
                });
            }
        }

        function showTouchChrome() {
            showChrome(false);
            scheduleChromeHide(3200, {
                allowInside: true,
                clearPreview: true,
            });
        }

        function hideTouchChrome() {
            clearTimeout(chromeTimer);
            closeSpeedMenu();
            closeChaptersMenu();
            root.classList.remove("is-chrome-visible", "has-preview");
            clearHoveredChapter();
        }

        function beginClosingVisualState() {
            clearTimeout(chromeTimer);
            clearTimeout(singleClickTimer);
            closeChaptersMenu();
            root.classList.add("is-closing");
            root.classList.remove("is-chrome-visible", "has-preview");
            clearHoveredChapter();
        }

        function easeOutQuart(progress) {
            return 1 - Math.pow(1 - progress, 4);
        }

        function getSubpath(points) {
            const lines = points
                .map((point, index) => `${index === 0 ? "M" : "L"} ${point[0].toFixed(2)} ${point[1].toFixed(2)}`)
                .join(" ");
            return `${lines} Z`;
        }

        function renderPlayIcon(progress) {
            if (!playPath) return;
            const subpaths = playIconShapes.play.map((playPoints, pathIndex) => {
                const pausePoints = playIconShapes.pause[pathIndex];
                const points = playPoints.map((point, pointIndex) => [
                    point[0] + (pausePoints[pointIndex][0] - point[0]) * progress,
                    point[1] + (pausePoints[pointIndex][1] - point[1]) * progress,
                ]);
                return getSubpath(points);
            });
            playPath.setAttribute("d", subpaths.join(" "));
        }

        function morphPlayIcon(isPlaying) {
            const target = isPlaying ? 1 : 0;
            if (playIconTarget === target) return;
            playIconTarget = target;
            cancelAnimationFrame(playIconFrame);

            const startProgress = playIconProgress;
            const distance = target - startProgress;
            const startTime = performance.now();
            const duration = 240;

            function tick(now) {
                const elapsed = Math.min((now - startTime) / duration, 1);
                const eased = easeOutQuart(elapsed);
                playIconProgress = startProgress + distance * eased;
                renderPlayIcon(playIconProgress);
                if (elapsed < 1) {
                    playIconFrame = requestAnimationFrame(tick);
                } else {
                    playIconProgress = target;
                    renderPlayIcon(playIconProgress);
                }
            }

            playIconFrame = requestAnimationFrame(tick);
        }

        function readChapters() {
            const duration = getDuration();
            const raw = [...root.querySelectorAll("[data-media-chapter]")].map((item) => ({
                start: Number(item.getAttribute("data-start")),
                title: item.getAttribute("data-title") || "",
            }));
            chapters = buildChaptersForDuration(duration, raw);
        }

        function renderChaptersMenu() {
            if (!chaptersList) return;
            chaptersList.textContent = "";
            chapterButtons = [];

            if (chapterCountNode) {
                chapterCountNode.textContent = String(chapters.length);
            }

            chapters.forEach((chapter, index) => {
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "chapter-row";
                const idx = document.createElement("span");
                idx.className = "chapter-index";
                idx.textContent = String(index + 1).padStart(2, "0");

                const name = document.createElement("span");
                name.className = "chapter-name";
                name.textContent = chapter.title || `Section ${index + 1}`;

                const ts = document.createElement("span");
                ts.className = "chapter-time";
                ts.textContent = buildMediaTimestampLabel(chapter.start);

                btn.append(idx, name, ts);
                btn.addEventListener(
                    "click",
                    () => {
                        seekTo(chapter.start);
                        showHud(chapter.title || buildMediaTimestampLabel(chapter.start));
                        closeChaptersMenu();
                        if (video.paused) {
                            video.play().catch(syncPlayState);
                        }
                    },
                    { signal },
                );
                chaptersList.append(btn);
                chapterButtons.push(btn);
            });
        }

        function renderChapters() {
            const duration = getDuration();
            readChapters();
            chapterTrack.textContent = "";
            segmentParts = [];

            if (!duration || !chapters.length) {
                const segment = document.createElement("span");
                const buffered = document.createElement("span");
                const fill = document.createElement("span");

                segment.className = "chapter";
                buffered.className = "buffered";
                fill.className = "fill";
                segment.append(buffered, fill);
                chapterTrack.append(segment);
                segmentParts.push({ start: 0, end: duration || 1, element: segment, buffered, fill });
                renderChaptersMenu();
                updateTimeline();
                return;
            }

            chapters.forEach((chapter) => {
                const segment = document.createElement("span");
                const buffered = document.createElement("span");
                const fill = document.createElement("span");
                const segmentDuration = Math.max(chapter.end - chapter.start, 0.01);

                segment.className = "chapter";
                buffered.className = "buffered";
                fill.className = "fill";
                segment.style.setProperty("--chapter-grow", String(segmentDuration));
                segment.append(buffered, fill);
                chapterTrack.append(segment);
                segmentParts.push({ ...chapter, element: segment, buffered, fill });
            });

            renderChaptersMenu();
            updateTimeline();
        }

        function syncVideoRatio() {
            const width = video.videoWidth;
            const height = video.videoHeight;
            if (!width || !height) return;
            root.style.setProperty("--video-ratio", `${width} / ${height}`);
            root.style.setProperty("--video-ratio-number", String(width / height));
        }

        function hasReadyFrame() {
            return Boolean(video.readyState >= 2 && video.videoWidth && video.videoHeight);
        }

        function syncMediaReadyState() {
            const isReady = hasReadyFrame();
            const isLoading = !isReady && !modal.hidden;
            if (video.readyState >= 1) syncVideoRatio();
            root.classList.toggle("is-media-ready", isReady);
            root.classList.toggle("is-loading", isLoading);
            root.setAttribute("aria-busy", String(isLoading));
            return isReady;
        }

        function getVisualProgressPercent(time) {
            const duration = getDuration();
            const trackRect = chapterTrack.getBoundingClientRect();
            const fallback = duration ? (time / duration) * 100 : 0;

            if (!duration || !trackRect.width || !segmentParts.length) return fallback;

            const segment =
                segmentParts.find((part, index) => {
                    const isLast = index === segmentParts.length - 1;
                    return time >= part.start && (time < part.end || isLast);
                }) || segmentParts[0];
            const segmentRect = segment.element?.getBoundingClientRect();
            if (!segmentRect?.width) return fallback;

            const segmentDuration = Math.max(segment.end - segment.start, 0.01);
            const segmentProgress = clampNumber((time - segment.start) / segmentDuration, 0, 1);
            const x = segmentRect.left - trackRect.left + segmentRect.width * segmentProgress;
            return clampNumber((x / trackRect.width) * 100, 0, 100);
        }

        function syncBufferedBars() {
            const ranges = getBufferedRanges();
            segmentParts.forEach((segment) => {
                if (!segment.buffered) return;
                const pct = computeBufferedPercentForSegment(ranges, segment.start, segment.end);
                segment.buffered.style.setProperty("--chapter-buffered", `${pct}%`);
            });
        }

        function updateTimeline(time) {
            const duration = getDuration();
            const renderTime =
                time ??
                (isDragging && pendingScrubTime !== null ? pendingScrubTime : video.currentTime);
            const current = clampNumber(renderTime || 0, 0, duration || 0);
            const percent = getVisualProgressPercent(current);

            scrubber.style.setProperty("--scrubber-left", `${percent}%`);
            syncBufferedBars();

            segmentParts.forEach((segment) => {
                const segmentDuration = Math.max(segment.end - segment.start, 0.01);
                const segmentPercent = clampNumber(
                    ((current - segment.start) / segmentDuration) * 100,
                    0,
                    100,
                );
                segment.fill.style.setProperty("--chapter-progress", `${segmentPercent}%`);
            });

            const activeIdx = resolveActiveChapterIndex(chapters, current);
            if (activeChapterNode && activeIdx >= 0) {
                const title = chapters[activeIdx]?.title || "";
                if (title) activeChapterNode.textContent = title;
            }
            chapterButtons.forEach((btn, idx) => {
                btn.classList.toggle("is-active", idx === activeIdx);
            });

            if (currentTimeNode) currentTimeNode.textContent = buildMediaTimestampLabel(current);
            if (durationNode) durationNode.textContent = buildMediaTimestampLabel(duration);

            timeline.setAttribute("aria-valuemax", String(Math.floor(duration || 0)));
            timeline.setAttribute("aria-valuenow", String(Math.floor(current)));
            timeline.setAttribute(
                "aria-valuetext",
                `${buildMediaTimestampLabel(current)} of ${buildMediaTimestampLabel(duration)}`,
            );
        }

        function syncPlayState() {
            const isPlaying = isVideoPlaying();
            const isEnded = Boolean(video.ended);

            root.classList.toggle("is-playing", isPlaying);
            root.classList.toggle("is-ended", isEnded);
            morphPlayIcon(isPlaying);
            playButton.setAttribute("aria-label", isPlaying ? "Pause video" : isEnded ? "Replay video" : "Play video");
            centerButton.setAttribute("aria-label", isPlaying ? "Pause video" : isEnded ? "Replay video" : "Play video");

            if (isPlaying && isPointerOverStage) {
                showChrome(true);
            } else {
                clearTimeout(chromeTimer);
            }
        }

        function syncVolumeState() {
            const volume = video.muted ? 0 : video.volume;
            const isMuted = video.muted || video.volume === 0;
            const volumeClass =
                volume <= 0.33
                    ? "is-volume-low"
                    : volume <= 0.66
                        ? "is-volume-mid"
                        : "is-volume-high";

            if (!video.muted && video.volume > 0) lastVolume = video.volume;

            root.classList.remove(...volumeClasses);
            root.classList.toggle("is-muted", isMuted);
            if (!isMuted) root.classList.add(volumeClass);

            muteButton.setAttribute("aria-label", isMuted ? "Unmute video" : "Mute video");
            volumeInput.value = String(volume);
            volumeInput.style.setProperty("--volume-percent", `${volume * 100}%`);
        }

        function syncFullscreenState() {
            const isFullscreen = document.fullscreenElement === shell;
            root.classList.toggle("is-fullscreen", isFullscreen);
            fullscreenButton.setAttribute("aria-label", isFullscreen ? "Exit fullscreen" : "Enter fullscreen");
        }

        function supportsPictureInPicture() {
            const supportsStandard =
                document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function";
            const supportsWebkit =
                typeof video.webkitSetPresentationMode === "function" &&
                typeof video.webkitSupportsPresentationMode === "function" &&
                video.webkitSupportsPresentationMode("picture-in-picture");
            return supportsStandard || supportsWebkit;
        }

        function isPictureInPicture() {
            return (
                document.pictureInPictureElement === video ||
                video.webkitPresentationMode === "picture-in-picture"
            );
        }

        function syncPictureInPictureState() {
            const isSupported = supportsPictureInPicture();
            const isActive = isPictureInPicture();
            pipButton.disabled = !isSupported;
            pipButton.setAttribute("aria-disabled", String(!isSupported));
            pipButton.setAttribute("aria-label", isActive ? "Exit picture in picture" : "Enter picture in picture");
            root.classList.toggle("is-pip", isActive);
        }

        function closeSpeedMenu() {
            speedMenu.hidden = true;
            speedButton.setAttribute("aria-expanded", "false");
        }

        function openSpeedMenu() {
            closeChaptersMenu();
            speedMenu.hidden = false;
            speedButton.setAttribute("aria-expanded", "true");
            showChrome(false);
        }

        function toggleSpeedMenu() {
            if (speedMenu.hidden) openSpeedMenu();
            else closeSpeedMenu();
        }

        function syncSpeedState(speed = video.playbackRate) {
            const nextSpeed = parseSpeed(speed) || 1;
            currentSpeed = nextSpeed;
            setPlaybackSpeed(nextSpeed, { includeDefault: true });
            syncSpeedOptions(nextSpeed);
        }

        function syncSpeedOptions(speed) {
            speedLabel.textContent = formatSpeed(speed);
            speedOptions.forEach((option) => {
                const optionSpeed = parseSpeed(option.getAttribute("data-speed"));
                const isActive = optionSpeed === speed;
                option.classList.toggle("is-active", isActive);
                option.setAttribute("aria-pressed", String(isActive));
            });
        }

        function syncLoopState() {
            if (!loopButton) return;
            const looping = Boolean(video.loop);
            loopButton.classList.toggle("is-active", looping);
            loopButton.setAttribute("aria-pressed", String(looping));
        }

        async function changePlaybackSpeed(speed) {
            const nextSpeed = parseSpeed(speed);
            if (!nextSpeed) return;

            const wasPlaying = isVideoPlaying();
            const duration = getDuration();
            const currentTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
            const restoreTime = duration
                ? clampNumber(currentTime + 0.001, 0, Math.max(duration - 0.001, 0))
                : currentTime;

            if (wasPlaying) video.pause();
            currentSpeed = nextSpeed;
            setPlaybackSpeed(nextSpeed);
            syncSpeedOptions(nextSpeed);
            showHud(formatSpeed(nextSpeed));

            if (Number.isFinite(restoreTime)) {
                try {
                    video.currentTime = restoreTime;
                } catch {
                    // Ignore seek errors while media metadata settles.
                }
                updateTimeline(currentTime);
            }

            if (wasPlaying) {
                try {
                    await video.play();
                } catch {
                    syncPlayState();
                }
            }
        }

        function clearPulse() {
            pulse.classList.remove("show-play", "show-pause");
        }

        function showPulse(type) {
            clearPulse();
            void pulse.offsetWidth;
            pulse.classList.add(type === "pause" ? "show-pause" : "show-play");
        }

        async function togglePlay({ showFeedback = false } = {}) {
            if (video.ended) {
                video.currentTime = 0;
                updateTimeline(0);
            }
            if (video.paused || video.ended) {
                if (showFeedback) showPulse("play");
                try {
                    await video.play();
                } catch {
                    syncPlayState();
                }
            } else {
                if (showFeedback) showPulse("pause");
                video.pause();
            }
        }

        function skipBy(deltaSec) {
            const duration = getDuration();
            if (!duration) return;
            const next = clampNumber(video.currentTime + deltaSec, 0, duration);
            video.currentTime = next;
            updateTimeline(next);
            showChrome(isVideoPlaying());
            showHud(formatSkipDelta(deltaSec));
        }

        function onStageClick(event) {
            const interactive = event.target.closest?.(
                "button, input, .controls, .player-header, [data-media-timeline]",
            );
            if (interactive) return;

            const shouldUseTouchChrome = isTouchInteraction(event);
            if (shouldUseTouchChrome) {
                if (touchStageHadChrome) hideTouchChrome();
                else showTouchChrome();
                return;
            }

            clearTimeout(singleClickTimer);
            singleClickTimer = setTimeout(() => {
                showChrome();
                togglePlay({ showFeedback: true }).catch(syncPlayState);
            }, 190);
        }

        function onStageDoubleClick(event) {
            const interactive = event.target.closest?.(
                "button, input, .controls, .player-header, [data-media-timeline]",
            );
            if (interactive || isTouchInteraction(event)) return;
            clearTimeout(singleClickTimer);
            toggleFullscreen().catch(syncFullscreenState);
        }

        async function togglePictureInPicture() {
            if (!supportsPictureInPicture()) return;
            if (document.pictureInPictureElement === video) {
                await document.exitPictureInPicture();
                return;
            }
            if (document.pictureInPictureElement) await document.exitPictureInPicture();
            if (
                document.pictureInPictureEnabled &&
                typeof video.requestPictureInPicture === "function"
            ) {
                await video.requestPictureInPicture();
                return;
            }
            if (typeof video.webkitSetPresentationMode === "function") {
                video.webkitSetPresentationMode(
                    video.webkitPresentationMode === "picture-in-picture"
                        ? "inline"
                        : "picture-in-picture",
                );
            }
        }

        function toggleMute() {
            if (video.muted || video.volume === 0) {
                video.muted = false;
                video.volume = lastVolume || 0.8;
                showHud(`${Math.round(video.volume * 100)}%`);
            } else {
                video.muted = true;
                showHud("Muted");
            }
            syncVolumeState();
        }

        function seekTo(time) {
            const duration = getDuration();
            if (!duration) return;
            video.currentTime = clampNumber(time, 0, duration);
            updateTimeline(video.currentTime);
        }

        function getTimelinePoint(event) {
            const duration = getDuration();
            const rect = timeline.getBoundingClientRect();
            const x = clampNumber(event.clientX - rect.left, 0, rect.width);
            const percent = rect.width ? x / rect.width : 0;
            return { x, percent, time: duration * percent };
        }

        function markPreviewFallback() {
            root.classList.add("is-preview-fallback");
        }

        function setHoveredChapter(time) {
            const activeSegment =
                segmentParts.find((part, index) => {
                    const isLast = index === segmentParts.length - 1;
                    return time >= part.start && (time < part.end || isLast);
                }) || null;

            segmentParts.forEach((part) => {
                part.element.classList.toggle("is-hovered", part === activeSegment);
            });
        }

        function clearHoveredChapter() {
            segmentParts.forEach((part) => part.element.classList.remove("is-hovered"));
        }

        function updatePreviewVideo(time) {
            if (!previewVideo || !Number.isFinite(time) || previewVideo.readyState < 1) return;
            cancelAnimationFrame(previewFrame);
            previewFrame = requestAnimationFrame(() => {
                try {
                    previewVideo.pause();
                    if (Math.abs(previewVideo.currentTime - time) > 0.12) {
                        previewVideo.currentTime = time;
                    }
                } catch {
                    markPreviewFallback();
                }
            });
        }

        function showPreview(event, time) {
            if (modal.hidden || root.classList.contains("is-closing")) return;
            const duration = getDuration();
            if (!duration) return;

            const timelineRect = timeline.getBoundingClientRect();
            const wrapRect = timeline.parentElement.getBoundingClientRect();
            const previewWidth = previewCard?.offsetWidth || 236;
            const left = computeScrubPreviewLeft(
                event.clientX,
                wrapRect.left,
                wrapRect.width,
                previewWidth,
            );
            const activeIdx = resolveActiveChapterIndex(chapters, time);
            const chapter = activeIdx >= 0 ? chapters[activeIdx] : { title: "" };
            setHoveredChapter(time);

            if (!isTouchInteraction(event) && previewCard) {
                previewCard.style.left = `${left}px`;
            }

            if (previewTimeNode) previewTimeNode.textContent = buildMediaTimestampLabel(time);
            if (previewTitleNode) previewTitleNode.textContent = chapter.title;
            if (previewCard) {
                previewCard.classList.toggle("has-title", Boolean(chapter.title.trim()));
            }

            root.classList.add("has-preview");
            showChrome(false);
            if (!isTouchInteraction(event)) {
                updatePreviewVideo(clampNumber(time, 0, duration));
            }
            if (timelineRect.width) {
                timeline.style.setProperty(
                    "--preview-percent",
                    `${((event.clientX - timelineRect.left) / timelineRect.width) * 100}%`,
                );
            }
        }

        function hidePreview() {
            root.classList.remove("has-preview");
            clearHoveredChapter();
            scheduleChromeHide(300);
        }

        function setTriggersExpanded(isExpanded) {
            openButtons.forEach((button) => {
                button.setAttribute("aria-expanded", String(isExpanded));
                button.classList.toggle("is-media-open", isExpanded);
            });
        }

        function openModal(trigger = null) {
            clearTimeout(closeTimer);
            clearTimeout(closeRevealTimer);
            loadMedia();
            activeBeforeOpen = trigger || document.activeElement;
            clearPulse();
            closeSpeedMenu();
            closeChaptersMenu();
            modal.hidden = false;
            root.classList.remove("is-close-ready", "is-closing");
            syncMediaReadyState();
            setTriggersExpanded(true);
            video.pause();
            showChrome(false);
            syncPlayState();
            syncLoopState();

            requestAnimationFrame(() => {
                root.classList.add("is-player-open");
                updateTimeline();
            });

            closeRevealTimer = setTimeout(() => {
                root.classList.add("is-close-ready");
            }, 130);

            setTimeout(() => {
                const focusTarget = hasReadyFrame()
                    ? playButton
                    : closeButtons.find((button) => button.classList.contains("close"));
                (focusTarget || playButton).focus({ preventScroll: true });
            }, 160);
        }

        async function closeModal() {
            if (isInline) {
                closeSpeedMenu();
                closeChaptersMenu();
                return;
            }
            clearTimeout(closeTimer);
            clearTimeout(closeRevealTimer);
            beginClosingVisualState();

            if (document.fullscreenElement === shell) {
                try {
                    await document.exitFullscreen();
                } catch {
                    // Ignore fullscreen exit errors.
                }
            }

            video.pause();
            hidePreview();
            clearTimeout(chromeTimer);
            clearPulse();
            closeSpeedMenu();
            closeChaptersMenu();
            isPointerOverStage = false;
            isDragging = false;
            activePointerId = null;
            pendingScrubTime = null;
            resumeAfterScrub = false;
            root.classList.remove(
                "is-player-open",
                "is-close-ready",
                "is-loading",
                "is-scrubbing",
                "is-chrome-visible",
            );
            root.setAttribute("aria-busy", "false");
            setTriggersExpanded(false);

            closeTimer = setTimeout(() => {
                modal.hidden = true;
                root.classList.remove("is-closing");
                if (activeBeforeOpen && document.contains(activeBeforeOpen)) {
                    activeBeforeOpen.focus({ preventScroll: true });
                } else if (openButtons[0]) {
                    openButtons[0].focus({ preventScroll: true });
                }
            }, 360);
        }

        function trapFocus(event) {
            const focusables = [
                ...modal.querySelectorAll(
                    'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])',
                ),
            ].filter((node) => node.offsetParent !== null);
            if (!focusables.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        }

        function onDocumentKeydown(event) {
            if (modal.hidden) return;
            if (isInline) {
                const insidePlayer =
                    root.contains(document.activeElement) ||
                    root.contains(event.target) ||
                    isPointerOverStage;
                if (!insidePlayer && !isVideoPlaying()) return;
            }
            const target = event.target;
            const isEditable =
                target instanceof HTMLElement &&
                (target.matches("input, textarea, select") || target.isContentEditable);
            const isInteractive =
                target instanceof HTMLElement &&
                target.closest("button, a, input, textarea, select, [role='button']");
            const key = event.key.toLowerCase();

            if (!isEditable && key === "m") {
                event.preventDefault();
                event.stopImmediatePropagation();
                toggleMute();
                return;
            }
            if (!isEditable && key === "f") {
                event.preventDefault();
                event.stopImmediatePropagation();
                toggleFullscreen().catch(syncFullscreenState);
                return;
            }
            if (!isEditable && key === "j") {
                event.preventDefault();
                event.stopImmediatePropagation();
                skipBy(-10);
                return;
            }
            if (!isEditable && key === "l") {
                event.preventDefault();
                event.stopImmediatePropagation();
                skipBy(10);
                return;
            }
            if (!isEditable && key === "k") {
                event.preventDefault();
                event.stopImmediatePropagation();
                togglePlay({ showFeedback: true }).catch(syncPlayState);
                return;
            }
            if (!isEditable && !isInteractive && event.key === " ") {
                event.preventDefault();
                event.stopImmediatePropagation();
                togglePlay({ showFeedback: true })
                    .catch(syncPlayState)
                    .finally(() => {
                        if (isTouchInteraction()) showTouchChrome();
                    });
                return;
            }
            if (event.key === "Escape") {
                if (!speedMenu.hidden) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    closeSpeedMenu();
                    speedButton.focus({ preventScroll: true });
                    return;
                }
                if (chaptersMenu && !chaptersMenu.hidden) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    closeChaptersMenu();
                    chaptersToggle?.focus({ preventScroll: true });
                    return;
                }
                if (!isInline) {
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    closeModal();
                }
                return;
            }
            if (!isInline && event.key === "Tab") {
                event.stopImmediatePropagation();
                trapFocus(event);
            }
        }

        function onTimelineKeydown(event) {
            const duration = getDuration();
            if (!duration) return;
            let delta = null;
            if (event.key === "ArrowLeft") delta = -5;
            if (event.key === "ArrowRight") delta = 5;
            if (event.key === "ArrowDown") delta = -15;
            if (event.key === "ArrowUp") delta = 15;
            if (event.key === "Home") {
                event.preventDefault();
                seekTo(0);
                return;
            }
            if (event.key === "End") {
                event.preventDefault();
                seekTo(duration);
                return;
            }
            if (delta !== null) {
                event.preventDefault();
                skipBy(delta);
            }
        }

        function startScrub(event) {
            const duration = getDuration();
            if (!duration) return;
            const point = getTimelinePoint(event);
            activePointerId = event.pointerId;
            isDragging = true;
            pendingScrubTime = point.time;
            resumeAfterScrub = isVideoPlaying();
            if (resumeAfterScrub) video.pause();

            root.classList.add("is-scrubbing");
            showChrome(false);
            timeline.setPointerCapture?.(event.pointerId);
            updateTimeline(point.time);
            showPreview(event, point.time);
            event.preventDefault();
        }

        function moveScrub(event) {
            const duration = getDuration();
            if (!duration) return;
            if (event.pointerType === "touch" && !isDragging) return;
            const point = getTimelinePoint(event);
            if (isDragging) {
                if (event.pointerId !== activePointerId) return;
                pendingScrubTime = point.time;
                updateTimeline(point.time);
            }
            showPreview(event, point.time);
        }

        function endScrub(event) {
            if (!isDragging && pendingScrubTime === null) return;
            if (activePointerId !== null && event.pointerId !== activePointerId) return;

            const commitTime = pendingScrubTime;
            const shouldResume = resumeAfterScrub;
            isDragging = false;
            activePointerId = null;
            pendingScrubTime = null;
            resumeAfterScrub = false;
            root.classList.remove("is-scrubbing");

            if (commitTime !== null) seekTo(commitTime);

            if (event.pointerType === "touch") {
                root.classList.remove("has-preview");
                clearHoveredChapter();
                if (shouldResume) {
                    video.play().catch(syncPlayState).finally(showTouchChrome);
                } else {
                    showTouchChrome();
                }
                return;
            }

            if (shouldResume) video.play().catch(syncPlayState);
            scheduleChromeHide(300);
        }

        function onDocumentPointerDown(event) {
            if (modal.hidden) return;
            if (!speedMenu.hidden && !speedRoot.contains(event.target)) {
                closeSpeedMenu();
            }
            if (chaptersMenu && !chaptersMenu.hidden && chaptersWrap && !chaptersWrap.contains(event.target)) {
                closeChaptersMenu();
            }
        }

        function onWindowResize() {
            updateTimeline();
        }

        async function toggleFullscreen() {
            if (document.fullscreenElement === shell) {
                await document.exitFullscreen();
                showHud("Normal view");
                return;
            }
            if (shell.requestFullscreen) {
                await shell.requestFullscreen();
                showHud("Fullscreen");
                return;
            }
            if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
        }

        openButtons.forEach((button) => {
            button.addEventListener("pointerenter", loadMedia, { signal });
            button.addEventListener("focus", loadMedia, { signal });
            button.addEventListener("pointerdown", loadMedia, { signal, passive: true });
            button.addEventListener("click", () => openModal(button), { signal });
        });
        closeButtons.forEach((button) => {
            button.addEventListener("pointerdown", beginClosingVisualState, { signal });
            button.addEventListener("click", closeModal, { signal });
        });
        playButton.addEventListener(
            "click",
            () => {
                const shouldUseTouchChrome = isTouchInteraction();
                if (shouldUseTouchChrome) showTouchChrome();
                togglePlay().catch(syncPlayState).finally(() => {
                    if (shouldUseTouchChrome) showTouchChrome();
                });
            },
            { signal },
        );
        rewindButton?.addEventListener("click", () => skipBy(-10), { signal });
        forwardButton?.addEventListener("click", () => skipBy(10), { signal });
        chaptersToggle?.addEventListener("click", (event) => {
            event.stopPropagation();
            toggleChaptersMenu();
        }, { signal });
        loopButton?.addEventListener(
            "click",
            (event) => {
                event.stopPropagation();
                video.loop = !video.loop;
                syncLoopState();
                showHud(video.loop ? "Loop on" : "Loop off");
            },
            { signal },
        );
        centerButton.addEventListener(
            "pointerup",
            (event) => {
                if (event.pointerType !== "touch") return;
                event.preventDefault();
                event.stopPropagation();
                lastCenterTouchToggle = performance.now();
                showTouchChrome();
                togglePlay().catch(syncPlayState).finally(showTouchChrome);
            },
            { signal },
        );
        centerButton.addEventListener(
            "click",
            (event) => {
                event.stopPropagation();
                if (performance.now() - lastCenterTouchToggle < 500) return;
                showTouchChrome();
                togglePlay().catch(syncPlayState).finally(showTouchChrome);
            },
            { signal },
        );
        centerButton.addEventListener("pointerdown", (event) => event.stopPropagation(), { signal });
        muteButton.addEventListener("click", toggleMute, { signal });
        speedButton.addEventListener("click", toggleSpeedMenu, { signal });
        speedOptions.forEach((option) => {
            option.addEventListener(
                "click",
                (event) => {
                    const shouldUseTouchChrome = isTouchInteraction(event);
                    const speed = parseSpeed(option.getAttribute("data-speed"));
                    event.preventDefault();
                    event.stopPropagation();
                    closeSpeedMenu();
                    if (shouldUseTouchChrome) showTouchChrome();
                    else speedButton.focus({ preventScroll: true });
                    if (speed) {
                        changePlaybackSpeed(speed).catch(syncPlayState).finally(() => {
                            if (shouldUseTouchChrome) showTouchChrome();
                        });
                    }
                },
                { signal },
            );
        });
        pipButton.addEventListener("click", () => togglePictureInPicture().catch(syncPictureInPictureState), { signal });
        fullscreenButton.addEventListener("click", () => toggleFullscreen().catch(syncFullscreenState), { signal });

        volumeInput.addEventListener(
            "input",
            () => {
                const volume = Number(volumeInput.value);
                video.volume = clampNumber(Number.isFinite(volume) ? volume : 1, 0, 1);
                video.muted = video.volume === 0;
                syncVolumeState();
            },
            { signal },
        );

        video.addEventListener(
            "loadedmetadata",
            () => {
                setPlaybackSpeed(currentSpeed, { includeDefault: true });
                syncVideoRatio();
                syncMediaReadyState();
                renderChapters();
                if (!didApplyInitialTime) {
                    const rawInit = Number(video.getAttribute("data-initial-time"));
                    const dur = getDuration();
                    if (Number.isFinite(rawInit) && rawInit > 0 && dur > 5) {
                        didApplyInitialTime = true;
                        video.currentTime = clampNumber(rawInit, 0, dur - 2);
                        updateTimeline(video.currentTime);
                    }
                }
            },
            { signal },
        );
        video.addEventListener("loadeddata", () => {
            syncMediaReadyState();
            syncBufferedBars();
        }, { signal });
        video.addEventListener("canplay", syncMediaReadyState, { signal });
        video.addEventListener("progress", syncBufferedBars, { signal });
        video.addEventListener("durationchange", renderChapters, { signal });
        video.addEventListener("timeupdate", () => updateTimeline(), { signal });
        video.addEventListener("play", syncPlayState, { signal });
        video.addEventListener("pause", syncPlayState, { signal });
        video.addEventListener("ended", syncPlayState, { signal });
        video.addEventListener("volumechange", syncVolumeState, { signal });
        video.addEventListener("enterpictureinpicture", syncPictureInPictureState, { signal });
        video.addEventListener("leavepictureinpicture", syncPictureInPictureState, { signal });
        video.addEventListener("webkitpresentationmodechanged", syncPictureInPictureState, { signal });
        pulse.addEventListener("animationend", clearPulse, { signal });
        previewVideo.addEventListener("error", markPreviewFallback, { signal });

        stage.addEventListener("pointerdown", (event) => {
            if (event.pointerType !== "touch") return;
            touchStageHadChrome = root.classList.contains("is-chrome-visible");
        }, { signal });
        stage.addEventListener("pointerenter", (event) => {
            isPointerOverStage = true;
            if (event.pointerType === "touch") {
                showTouchChrome();
                return;
            }
            showChrome(isVideoPlaying());
        }, { signal });
        stage.addEventListener("pointermove", (event) => {
            isPointerOverStage = true;
            if (event.pointerType === "touch") {
                showTouchChrome();
                return;
            }
            showChrome(isVideoPlaying());
        }, { signal });
        stage.addEventListener("pointerleave", (event) => {
            isPointerOverStage = false;
            if (event.pointerType === "touch") return;
            hidePreview();
            hideChrome();
        }, { signal });
        stage.addEventListener("click", onStageClick, { signal });
        stage.addEventListener("dblclick", onStageDoubleClick, { signal });

        root.addEventListener("pointerdown", (event) => {
            lastPointerWasTouch = event.pointerType === "touch";
            if (lastPointerWasTouch && event.target.closest?.(".controls, .seek, .player-header")) {
                showTouchChrome();
            }
        }, { signal, capture: true });
        root.addEventListener("focusin", (event) => {
            if (event.target.closest?.("[data-media-close]")) return;
            showChrome(false);
        }, { signal });
        root.addEventListener("focusout", (event) => {
            if (event.relatedTarget instanceof Node && root.contains(event.relatedTarget)) return;
            scheduleChromeHide();
        }, { signal });

        timeline.addEventListener("pointerdown", startScrub, { signal });
        timeline.addEventListener("pointermove", moveScrub, { signal });
        timeline.addEventListener("pointerleave", () => {
            if (!isDragging) hidePreview();
        }, { signal });
        timeline.addEventListener("pointerup", endScrub, { signal });
        timeline.addEventListener("pointercancel", endScrub, { signal });
        timeline.addEventListener("lostpointercapture", endScrub, { signal });
        timeline.addEventListener("keydown", onTimelineKeydown, { signal });

        document.addEventListener("keydown", onDocumentKeydown, { signal, capture: true });
        document.addEventListener("pointerdown", onDocumentPointerDown, { signal, capture: true });
        document.addEventListener("fullscreenchange", syncFullscreenState, { signal });
        window.addEventListener("resize", onWindowResize, { signal });

        if (isInline) {
            modal.hidden = false;
            root.classList.add("is-player-open", "is-chrome-visible");
            loadMedia();
        }
        syncSpeedState(currentSpeed);
        if (video.readyState >= 1) {
            syncVideoRatio();
            renderChapters();
        } else {
            updateTimeline();
        }
        syncMediaReadyState();
        syncPlayState();
        syncVolumeState();
        syncLoopState();
        syncFullscreenState();
        syncPictureInPictureState();

        cleanups.set(root, () => {
            clearTimeout(closeTimer);
            clearTimeout(closeRevealTimer);
            clearTimeout(chromeTimer);
            clearTimeout(hudTimer);
            clearTimeout(singleClickTimer);
            cancelAnimationFrame(previewFrame);
            cancelAnimationFrame(playIconFrame);
            controller.abort();
        });
    });
}
