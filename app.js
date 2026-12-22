(() => {
  const AYAHS = window.YASIN_AYAHS || [];
  const STORAGE_KEY = 'yasin_tilaveti_state_v1';
  const OFFLINE_AUDIO_SRC = 'audio/yasin-alafasy.mp3';
  const REMOTE_FULL_AUDIO_SRC = 'https://download.quranicaudio.com/quran/mishaari_raashid_al_3afaasee/036.mp3';

  const RECITER_NAMES = {
    'ar.alafasy': 'Mishary Rashid Alafasy',
    'ar.husary': 'Mahmud Halil el-Husari',
    'ar.mahermuaiqly': 'Maher Al-Muaiqly'
  };

  const SPEEDS = [0.85, 1.0, 1.15, 1.25];
  const REPEATS = [
    { id: 'off', label: 'Tekrar: Kapalı' },
    { id: 'ayah', label: 'Tekrar: Ayet' },
    { id: 'surah', label: 'Tekrar: Sure' }
  ];

  // App State
  const defaultPrefs = {
    theme: 'light',
    mode: 'synced', // 'synced' | 'offline'
    reciter: 'ar.alafasy',
    speedIdx: 1,
    repeatIdx: 0,
    autoScroll: true,
    showArabic: true,
    showLat: true,
    showMeal: true,
    fontScale: 1.0,
    lastAyahIdx: 0,
    completedDates: [], // ['2026-12-22', ...]
    totalCount: 0,
    reminderEnabled: false,
    reminderTime: '09:00',
    lastRemindedDate: ''
  };

  let state = loadState();
  let isPlaying = false;
  let currentIdx = Math.max(0, Math.min(AYAHS.length - 1, state.lastAyahIdx || 0));
  let isSeeking = false;
  let fallbackTriggered = false;
  let toastTimer = null;

  const audio = document.getElementById('audioPlayer');
  const preloader = new Audio();
  preloader.preload = 'auto';

  // DOM References
  const el = {
    html: document.documentElement,
    ayahList: document.getElementById('ayahList'),
    heroCard: document.querySelector('.hero-card'),
    heroPlayBtn: document.getElementById('heroPlayBtn'),
    heroPlayIcon: document.getElementById('heroPlayIcon'),
    heroPlayLabel: document.getElementById('heroPlayLabel'),
    statusBadge: document.getElementById('statusBadge'),
    waveBars: document.getElementById('waveBars'),
    currentLabel: document.getElementById('currentLabel'),
    timeDisplay: document.getElementById('timeDisplay'),
    progressSlider: document.getElementById('progressSlider'),
    modeSynced: document.getElementById('modeSynced'),
    modeOffline: document.getElementById('modeOffline'),
    reciterWrap: document.getElementById('reciterWrap'),
    reciterSelect: document.getElementById('reciterSelect'),
    btnPrev: document.getElementById('btnPrev'),
    btnStop: document.getElementById('btnStop'),
    btnNext: document.getElementById('btnNext'),
    btnSpeed: document.getElementById('btnSpeed'),
    btnRepeat: document.getElementById('btnRepeat'),
    btnAutoScroll: document.getElementById('btnAutoScroll'),
    toggleArabic: document.getElementById('toggleArabic'),
    toggleLat: document.getElementById('toggleLat'),
    toggleMeal: document.getElementById('toggleMeal'),
    fontDown: document.getElementById('fontDown'),
    fontUp: document.getElementById('fontUp'),
    btnMarkToday: document.getElementById('btnMarkToday'),
    btnTheme: document.getElementById('btnTheme'),
    themeIcon: document.getElementById('themeIcon'),
    btnTracker: document.getElementById('btnTracker'),
    todayDot: document.getElementById('todayDot'),
    trackerSummary: document.getElementById('trackerSummary'),
    btnDua: document.getElementById('btnDua'),
    btnOpenDuaBottom: document.getElementById('btnOpenDuaBottom'),
    btnRestartBottom: document.getElementById('btnRestartBottom'),
    miniPlayer: document.getElementById('miniPlayer'),
    miniPlayBtn: document.getElementById('miniPlayBtn'),
    miniTitle: document.getElementById('miniTitle'),
    miniSub: document.getElementById('miniSub'),
    miniPrev: document.getElementById('miniPrev'),
    miniFocus: document.getElementById('miniFocus'),
    miniNext: document.getElementById('miniNext'),
    trackerModal: document.getElementById('trackerModal'),
    duaModal: document.getElementById('duaModal'),
    statToday: document.getElementById('statToday'),
    statStreak: document.getElementById('statStreak'),
    statTotal: document.getElementById('statTotal'),
    historyGrid: document.getElementById('historyGrid'),
    reminderTime: document.getElementById('reminderTime'),
    reminderEnabled: document.getElementById('reminderEnabled'),
    btnModalMarkToday: document.getElementById('btnModalMarkToday'),
    btnResetHistory: document.getElementById('btnResetHistory'),
    toast: document.getElementById('toast')
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultPrefs };
      return { ...defaultPrefs, ...JSON.parse(raw) };
    } catch {
      return { ...defaultPrefs };
    }
  }

  function saveState() {
    try {
      state.lastAyahIdx = currentIdx;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  function toArabicDigits(num) {
    const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
    return String(num).replace(/\d/g, d => digits[Number(d)]);
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function getTodayKey(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function showToast(msg, duration = 3200) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('show');
    }, duration);
  }

  // Group identical consecutive Diyanet meals so combined translations look clean
  function computeMealGroups() {
    const groups = new Array(AYAHS.length);
    let i = 0;
    while (i < AYAHS.length) {
      let j = i;
      while (j + 1 < AYAHS.length && AYAHS[j + 1].tr === AYAHS[i].tr) {
        j++;
      }
      for (let k = i; k <= j; k++) {
        groups[k] = {
          startNum: AYAHS[i].n,
          endNum: AYAHS[j].n,
          isCombined: j > i,
          isFirst: k === i
        };
      }
      i = j + 1;
    }
    return groups;
  }

  function renderAyahs() {
    const groups = computeMealGroups();
    const frag = document.createDocumentFragment();

    AYAHS.forEach((ayah, idx) => {
      const grp = groups[idx];
      const card = document.createElement('article');
      card.className = 'ayah-card';
      card.id = `ayah-${ayah.n}`;
      card.dataset.index = String(idx);

      let mealHtml = '';
      if (grp.isCombined && grp.isFirst) {
        mealHtml = `<span class="meal-group-tag">${grp.startNum}–${grp.endNum}. ayetler ortak meali:</span>${escapeHtml(ayah.tr)}`;
      } else if (grp.isCombined && !grp.isFirst) {
        mealHtml = `<span class="meal-group-tag">↳ ${grp.startNum}–${grp.endNum}. ayetlerle birlikte meal edilmiştir</span>`;
      } else {
        mealHtml = escapeHtml(ayah.tr);
      }

      card.innerHTML = `
        <div class="ayah-head">
          <span class="ayah-num-pill">Ayet ${ayah.n} · Sayfa ${ayah.page}</span>
          <button class="ayah-play-mini" type="button" data-play-idx="${idx}">▶ Bu ayetten oku</button>
        </div>
        <div class="ayah-arabic" lang="ar" dir="rtl">
          ${escapeHtml(ayah.ar)}<span class="ayah-end-mark">۝${toArabicDigits(ayah.n)}</span>
        </div>
        <p class="ayah-lat">${escapeHtml(ayah.lat)}</p>
        <p class="ayah-meal">${mealHtml}</p>
      `;

      card.addEventListener('click', (e) => {
        if (e.target.closest('.ayah-play-mini')) return;
        playFromAyah(idx);
      });

      card.querySelector('.ayah-play-mini').addEventListener('click', () => {
        playFromAyah(idx);
      });

      frag.appendChild(card);
    });

    el.ayahList.innerHTML = '';
    el.ayahList.appendChild(frag);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getAyahAudioUrl(idx) {
    const ayah = AYAHS[idx];
    return `https://cdn.islamic.network/quran/audio/128/${state.reciter}/${ayah.g}.mp3`;
  }

  function preloadNextAyah(idx) {
    if (state.mode !== 'synced') return;
    const nextIdx = idx + 1;
    if (nextIdx < AYAHS.length) {
      preloader.src = getAyahAudioUrl(nextIdx);
    }
  }

  function highlightActiveAyah(shouldScroll = false, forceScroll = false) {
    document.querySelectorAll('.ayah-card.active').forEach(c => c.classList.remove('active'));
    const ayah = AYAHS[currentIdx];
    if (!ayah) return;
    const card = document.getElementById(`ayah-${ayah.n}`);
    if (card) {
      card.classList.add('active');
      if (forceScroll || (shouldScroll && state.autoScroll)) {
        requestAnimationFrame(() => {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      }
    }
    updateLabels();
  }

  function updateLabels() {
    const ayah = AYAHS[currentIdx] || AYAHS[0];
    const reciterTitle = state.mode === 'offline'
      ? 'Mishary Rashid Alafasy · Çevrimdışı'
      : RECITER_NAMES[state.reciter] || 'Mishary Rashid Alafasy';

    if (state.mode === 'synced') {
      el.currentLabel.textContent = `Ayet ${ayah.n} / ${AYAHS.length}`;
      el.miniTitle.textContent = `Yasin-i Şerif · Ayet ${ayah.n} / ${AYAHS.length}`;
    } else {
      el.currentLabel.textContent = 'Tam Sure · Kesintisiz Tilavet';
      el.miniTitle.textContent = 'Yasin-i Şerif · Tam Sure Tilavet';
    }
    el.miniSub.textContent = reciterTitle;
  }

  function setPlayingVisuals(playing) {
    isPlaying = playing;
    el.heroPlayBtn.classList.toggle('playing', playing);
    el.waveBars.classList.toggle('active', playing);
    el.heroPlayIcon.textContent = playing ? '⏸' : '▶';
    el.heroPlayLabel.textContent = playing ? 'Duraklat' : 'Yasin Oku';
    el.miniPlayBtn.textContent = playing ? '⏸' : '▶';

    if (playing) {
      el.statusBadge.textContent = state.mode === 'offline'
        ? 'Çevrimdışı tam tilavet okunuyor...'
        : `Ayet ${AYAHS[currentIdx].n} / ${AYAHS.length} okunuyor...`;
    } else {
      el.statusBadge.textContent = 'Hazır · Tek tuşla devam edebilirsin';
    }
  }

  function loadAndPlaySynced(idx, shouldScroll = true, forceScroll = false) {
    currentIdx = Math.max(0, Math.min(AYAHS.length - 1, idx));
    fallbackTriggered = false;
    highlightActiveAyah(shouldScroll, forceScroll);
    saveState();

    const targetUrl = getAyahAudioUrl(currentIdx);
    audio.src = targetUrl;
    audio.playbackRate = SPEEDS[state.speedIdx];
    el.statusBadge.textContent = `Ayet ${AYAHS[currentIdx].n} yükleniyor...`;

    audio.play()
      .then(() => {
        setPlayingVisuals(true);
        preloadNextAyah(currentIdx);
      })
      .catch((err) => {
        console.warn('Ayah play error:', err);
        triggerOfflineFallback();
      });
  }

  function loadAndPlayOffline(resetPosition = false, useRemote = false) {
    const targetSrc = useRemote ? REMOTE_FULL_AUDIO_SRC : OFFLINE_AUDIO_SRC;
    const currentSrc = audio.getAttribute('data-mode-src');
    if (currentSrc !== targetSrc) {
      audio.src = targetSrc;
      audio.setAttribute('data-mode-src', targetSrc);
      audio.currentTime = 0;
    } else if (resetPosition) {
      audio.currentTime = 0;
    }
    audio.playbackRate = SPEEDS[state.speedIdx];
    audio.play()
      .then(() => {
        setPlayingVisuals(true);
      })
      .catch((err) => {
        if (!useRemote) {
          loadAndPlayOffline(resetPosition, true);
          return;
        }
        console.error('Full surah audio error:', err);
        setPlayingVisuals(false);
        showToast('Ses başlatılamadı. Tekrar deneyin.');
      });
  }

  function triggerOfflineFallback() {
    if (fallbackTriggered || state.mode === 'offline') {
      setPlayingVisuals(false);
      return;
    }
    fallbackTriggered = true;
    state.mode = 'offline';
    applyModeUI();
    saveState();
    showToast('Çevrimiçi bağlantı alınamadı — çevrimdışı tam tilavete geçildi.', 4200);
    loadAndPlayOffline(true);
  }

  function playFromAyah(idx, forceScroll = false) {
    if (state.mode !== 'synced') {
      state.mode = 'synced';
      applyModeUI();
      audio.removeAttribute('data-mode-src');
    }
    loadAndPlaySynced(idx, true, forceScroll);
  }

  function togglePlay() {
    if (isPlaying) {
      audio.pause();
      setPlayingVisuals(false);
      return;
    }

    if (state.mode === 'offline') {
      loadAndPlayOffline(false);
    } else {
      // Resume if current audio already loaded and paused mid-ayah
      if (audio.src && audio.src.includes(`/${AYAHS[currentIdx].g}.mp3`) && audio.currentTime > 0 && !audio.ended) {
        audio.playbackRate = SPEEDS[state.speedIdx];
        audio.play()
          .then(() => setPlayingVisuals(true))
          .catch(() => loadAndPlaySynced(currentIdx, true));
      } else {
        loadAndPlaySynced(currentIdx, true);
      }
    }
  }

  function stopPlayback() {
    audio.pause();
    audio.currentTime = 0;
    setPlayingVisuals(false);
    if (state.mode === 'synced') {
      currentIdx = 0;
      highlightActiveAyah(false);
      el.progressSlider.value = 0;
      el.timeDisplay.textContent = '00:00 / 00:00';
      saveState();
    } else {
      el.progressSlider.value = 0;
    }
    el.statusBadge.textContent = 'Başa sarıldı · Tek tuşla başlat';
  }

  function handlePrev() {
    if (state.mode === 'offline') {
      audio.currentTime = Math.max(0, audio.currentTime - 15);
      return;
    }
    if (currentIdx > 0) {
      loadAndPlaySynced(currentIdx - 1, true);
    } else {
      audio.currentTime = 0;
    }
  }

  function handleNext() {
    if (state.mode === 'offline') {
      if (Number.isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration - 1, audio.currentTime + 15);
      }
      return;
    }
    if (currentIdx < AYAHS.length - 1) {
      loadAndPlaySynced(currentIdx + 1, true);
    }
  }

  // Audio Events
  audio.addEventListener('timeupdate', () => {
    if (isSeeking) return;
    const cur = audio.currentTime || 0;
    const dur = audio.duration || 0;
    el.timeDisplay.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;

    if (state.mode === 'offline') {
      if (dur > 0) {
        el.progressSlider.value = ((cur / dur) * 100).toFixed(1);
      }
    } else {
      const ayahProgress = dur > 0 ? cur / dur : 0;
      const totalPct = ((currentIdx + ayahProgress) / AYAHS.length) * 100;
      el.progressSlider.value = totalPct.toFixed(2);
    }
  });

  audio.addEventListener('ended', () => {
    const repeatMode = REPEATS[state.repeatIdx].id;

    if (state.mode === 'offline') {
      markTodayCompleted(true);
      if (repeatMode === 'surah') {
        audio.currentTime = 0;
        audio.play();
      } else {
        setPlayingVisuals(false);
        el.statusBadge.textContent = 'Yasin-i Şerif tamamlandı · Allah kabul etsin';
        showToast('Yasin-i Şerif tamamlandı! Günlük kaydınıza eklendi.', 4500);
      }
      return;
    }

    // Synced ayah mode
    if (repeatMode === 'ayah') {
      audio.currentTime = 0;
      audio.play();
      return;
    }

    if (currentIdx < AYAHS.length - 1) {
      loadAndPlaySynced(currentIdx + 1, true);
    } else {
      // Completed all 83 ayahs!
      markTodayCompleted(true);
      if (repeatMode === 'surah') {
        loadAndPlaySynced(0, true);
      } else {
        setPlayingVisuals(false);
        el.progressSlider.value = 100;
        el.statusBadge.textContent = 'Yasin-i Şerif tamamlandı · Allah kabul etsin';
        showToast('Yasin-i Şerif tamamlandı! Günlük kaydınıza eklendi.', 4500);
      }
    }
  });

  audio.addEventListener('error', () => {
    if (state.mode === 'synced' && isPlaying) {
      triggerOfflineFallback();
    } else if (state.mode === 'offline' && audio.getAttribute('data-mode-src') === OFFLINE_AUDIO_SRC) {
      loadAndPlayOffline(false, true);
    }
  });

  // Slider Seeking
  el.progressSlider.addEventListener('input', () => {
    isSeeking = true;
  });

  el.progressSlider.addEventListener('change', () => {
    const pct = Number(el.progressSlider.value) / 100;
    if (state.mode === 'offline') {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        audio.currentTime = pct * audio.duration;
      }
    } else {
      const targetIdx = Math.min(AYAHS.length - 1, Math.floor(pct * AYAHS.length));
      if (isPlaying) {
        loadAndPlaySynced(targetIdx, true);
      } else {
        currentIdx = targetIdx;
        highlightActiveAyah(true);
        saveState();
      }
    }
    isSeeking = false;
  });

  // Mode Switch
  function applyModeUI() {
    const isSynced = state.mode === 'synced';
    el.modeSynced.classList.toggle('active', isSynced);
    el.modeSynced.setAttribute('aria-selected', String(isSynced));
    el.modeOffline.classList.toggle('active', !isSynced);
    el.modeOffline.setAttribute('aria-selected', String(!isSynced));
    el.reciterWrap.style.display = isSynced ? '' : 'none';
    updateLabels();
  }

  el.modeSynced.addEventListener('click', () => {
    if (state.mode === 'synced') return;
    const wasPlaying = isPlaying;
    audio.pause();
    audio.removeAttribute('data-mode-src');
    state.mode = 'synced';
    applyModeUI();
    saveState();
    if (wasPlaying) {
      loadAndPlaySynced(currentIdx, true);
    } else {
      setPlayingVisuals(false);
      highlightActiveAyah(false);
    }
  });

  el.modeOffline.addEventListener('click', () => {
    if (state.mode === 'offline') return;
    const wasPlaying = isPlaying;
    audio.pause();
    state.mode = 'offline';
    applyModeUI();
    saveState();
    if (wasPlaying) {
      loadAndPlayOffline(true);
    } else {
      setPlayingVisuals(false);
      el.progressSlider.value = 0;
      el.timeDisplay.textContent = '00:00 / 00:00';
    }
  });

  // Reciter Change
  el.reciterSelect.addEventListener('change', () => {
    state.reciter = el.reciterSelect.value;
    saveState();
    updateLabels();
    if (isPlaying && state.mode === 'synced') {
      loadAndPlaySynced(currentIdx, false);
    }
    showToast(`Hafız: ${RECITER_NAMES[state.reciter]}`);
  });

  // Speed, Repeat, AutoScroll
  function applyPlaybackControlsUI() {
    el.btnSpeed.textContent = `${SPEEDS[state.speedIdx].toFixed(2).replace(/\.00$/, '.0')}x`;
    el.btnRepeat.textContent = REPEATS[state.repeatIdx].label;
    el.btnRepeat.classList.toggle('active', state.repeatIdx > 0);
    el.btnAutoScroll.textContent = state.autoScroll ? 'Oto Takip: Açık' : 'Oto Takip: Kapalı';
    el.btnAutoScroll.classList.toggle('active', state.autoScroll);
  }

  el.btnSpeed.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    audio.playbackRate = SPEEDS[state.speedIdx];
    applyPlaybackControlsUI();
    saveState();
  });

  el.btnRepeat.addEventListener('click', () => {
    state.repeatIdx = (state.repeatIdx + 1) % REPEATS.length;
    applyPlaybackControlsUI();
    saveState();
  });

  el.btnAutoScroll.addEventListener('click', () => {
    state.autoScroll = !state.autoScroll;
    applyPlaybackControlsUI();
    saveState();
  });

  // Quick Jumps
  document.querySelectorAll('.qj-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const ayahNum = Number(btn.dataset.jump);
      const idx = Math.max(0, Math.min(AYAHS.length - 1, ayahNum - 1));
      playFromAyah(idx, true);
    });
  });

  // Display Toggles & Font Scaling
  function applyDisplayUI() {
    el.ayahList.classList.toggle('hide-arabic', !state.showArabic);
    el.ayahList.classList.toggle('hide-lat', !state.showLat);
    el.ayahList.classList.toggle('hide-meal', !state.showMeal);
    el.toggleArabic.classList.toggle('active', state.showArabic);
    el.toggleLat.classList.toggle('active', state.showLat);
    el.toggleMeal.classList.toggle('active', state.showMeal);

    const s = state.fontScale;
    el.html.style.setProperty('--arabic-size', `${(2.15 * s).toFixed(2)}rem`);
    el.html.style.setProperty('--lat-size', `${(1.02 * s).toFixed(2)}rem`);
    el.html.style.setProperty('--meal-size', `${(1.02 * s).toFixed(2)}rem`);
  }

  el.toggleArabic.addEventListener('click', () => {
    state.showArabic = !state.showArabic;
    applyDisplayUI();
    saveState();
  });

  el.toggleLat.addEventListener('click', () => {
    state.showLat = !state.showLat;
    applyDisplayUI();
    saveState();
  });

  el.toggleMeal.addEventListener('click', () => {
    state.showMeal = !state.showMeal;
    applyDisplayUI();
    saveState();
  });

  el.fontUp.addEventListener('click', () => {
    state.fontScale = Math.min(1.45, +(state.fontScale + 0.1).toFixed(2));
    applyDisplayUI();
    saveState();
  });

  el.fontDown.addEventListener('click', () => {
    state.fontScale = Math.max(0.75, +(state.fontScale - 0.1).toFixed(2));
    applyDisplayUI();
    saveState();
  });

  // Theme
  function applyTheme() {
    el.html.setAttribute('data-theme', state.theme);
    el.themeIcon.textContent = state.theme === 'dark' ? '☀' : '☾';
  }

  el.btnTheme.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    saveState();
  });

  // Daily Tracker
  function calculateStreak() {
    const set = new Set(state.completedDates);
    let streak = 0;
    let offset = set.has(getTodayKey(0)) ? 0 : -1;
    while (set.has(getTodayKey(offset))) {
      streak++;
      offset--;
    }
    return streak;
  }

  function markTodayCompleted(autoFromAudio = false) {
    const today = getTodayKey(0);
    if (!state.completedDates.includes(today)) {
      state.completedDates.push(today);
      state.totalCount = (state.totalCount || 0) + 1;
      saveState();
      updateTrackerUI();
      if (!autoFromAudio) {
        showToast('Bugünkü Yasin okumanız kaydedildi. Allah kabul etsin!');
      }
    } else if (autoFromAudio) {
      state.totalCount = (state.totalCount || 0) + 1;
      saveState();
      updateTrackerUI();
    } else {
      showToast('Bugün zaten tamamlandı olarak kayıtlı.');
    }
  }

  function updateTrackerUI() {
    const today = getTodayKey(0);
    const doneToday = state.completedDates.includes(today);
    const streak = calculateStreak();

    el.todayDot.classList.toggle('done', doneToday);
    el.trackerSummary.textContent = doneToday
      ? `Bugün: Okundu ✓ · ${streak} Seri`
      : `Bugün: Bekliyor · ${streak} Seri`;

    el.btnMarkToday.classList.toggle('done', doneToday);
    el.btnMarkToday.textContent = doneToday ? 'Bugün Okundu ✓' : 'Bugün Okudum ✓';

    el.statToday.textContent = doneToday ? 'Okundu ✓' : 'Bekliyor';
    el.statStreak.textContent = `${streak} gün`;
    el.statTotal.textContent = String(state.totalCount || state.completedDates.length);

    el.btnModalMarkToday.textContent = doneToday
      ? 'Bugün Kayıtlı ✓ (+1 Ekle)'
      : 'Bugünü Tamamlandı İşaretle';

    // Render last 14 days
    const dayNames = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
    const set = new Set(state.completedDates);
    el.historyGrid.innerHTML = '';
    for (let i = -13; i <= 0; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const key = getTodayKey(i);
      const isDone = set.has(key);
      const cell = document.createElement('div');
      cell.className = `day-cell${isDone ? ' done' : ''}`;
      cell.innerHTML = `
        <div>${dayNames[d.getDay()]} ${d.getDate()}</div>
        <span class="day-mark">${isDone ? '✓' : '·'}</span>
      `;
      el.historyGrid.appendChild(cell);
    }

    el.reminderTime.value = state.reminderTime || '09:00';
    el.reminderEnabled.checked = Boolean(state.reminderEnabled);
  }

  el.btnMarkToday.addEventListener('click', () => markTodayCompleted(false));
  el.btnModalMarkToday.addEventListener('click', () => {
    const today = getTodayKey(0);
    if (state.completedDates.includes(today)) {
      state.totalCount = (state.totalCount || 0) + 1;
      saveState();
      updateTrackerUI();
      showToast('Ek Yasin okumanız toplam sayaca eklendi.');
    } else {
      markTodayCompleted(false);
    }
  });

  el.btnResetHistory.addEventListener('click', () => {
    if (confirm('Tüm günlük Yasin kayıtlarını sıfırlamak istiyor musunuz?')) {
      state.completedDates = [];
      state.totalCount = 0;
      saveState();
      updateTrackerUI();
      showToast('Okuma kayıtları sıfırlandı.');
    }
  });

  el.reminderTime.addEventListener('change', () => {
    state.reminderTime = el.reminderTime.value || '09:00';
    saveState();
  });

  el.reminderEnabled.addEventListener('change', () => {
    state.reminderEnabled = el.reminderEnabled.checked;
    saveState();
    if (state.reminderEnabled) {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      showToast(`Günlük hatırlatma ${state.reminderTime} için açıldı.`);
    } else {
      showToast('Günlük hatırlatma kapatıldı.');
    }
  });

  // Gentle chime using Web Audio API for reminder
  function playGentleChime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.18);
        gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.18 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.6);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + i * 0.18);
        osc.stop(ctx.currentTime + i * 0.18 + 0.65);
      });
    } catch {
      // Ignore audio context autoplay restrictions
    }
  }

  function checkDailyReminder() {
    if (!state.reminderEnabled) return;
    const today = getTodayKey(0);
    if (state.lastRemindedDate === today) return;
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (hhmm === state.reminderTime) {
      state.lastRemindedDate = today;
      saveState();
      playGentleChime();
      showToast('Günlük Yasin-i Şerif vakti! Tek tuşla başlatabilirsin.', 7000);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Yasin-i Şerif Vakti', {
          body: 'Günlük Yasin tilaveti için tek tuşla başlatabilirsiniz.'
        });
      }
    }
  }

  setInterval(checkDailyReminder, 20000);

  // Modals
  function openModal(modalEl) {
    modalEl.hidden = false;
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
  }

  el.btnTracker.addEventListener('click', () => {
    updateTrackerUI();
    openModal(el.trackerModal);
  });

  el.btnDua.addEventListener('click', () => openModal(el.duaModal));
  el.btnOpenDuaBottom.addEventListener('click', () => openModal(el.duaModal));
  el.btnRestartBottom.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (state.mode === 'offline') {
      loadAndPlayOffline(true);
    } else {
      loadAndPlaySynced(0, true);
    }
  });

  document.querySelectorAll('.modal-close').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.close);
      if (target) closeModal(target);
    });
  });

  [el.trackerModal, el.duaModal].forEach(backdrop => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  // Main Transport Wire-up
  el.heroPlayBtn.addEventListener('click', togglePlay);
  el.miniPlayBtn.addEventListener('click', togglePlay);
  el.btnPrev.addEventListener('click', handlePrev);
  el.miniPrev.addEventListener('click', handlePrev);
  el.btnNext.addEventListener('click', handleNext);
  el.miniNext.addEventListener('click', handleNext);
  el.btnStop.addEventListener('click', stopPlayback);
  el.miniFocus.addEventListener('click', () => {
    const ayah = AYAHS[currentIdx];
    const card = ayah && document.getElementById(`ayah-${ayah.n}`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      togglePlay();
    } else if (e.code === 'ArrowRight') {
      handleNext();
    } else if (e.code === 'ArrowLeft') {
      handlePrev();
    } else if (e.code === 'Escape') {
      closeModal(el.trackerModal);
      closeModal(el.duaModal);
    }
  });

  // Sticky Mini-Player visibility
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        const heroVisible = entries[0].isIntersecting;
        el.miniPlayer.classList.toggle('visible', !heroVisible);
        el.miniPlayer.setAttribute('aria-hidden', String(heroVisible));
      },
      { threshold: 0.08 }
    );
    observer.observe(el.heroCard);
  }

  // Initialize App
  function init() {
    el.reciterSelect.value = state.reciter;
    applyTheme();
    applyModeUI();
    applyPlaybackControlsUI();
    applyDisplayUI();
    renderAyahs();
    highlightActiveAyah(false);
    updateTrackerUI();
  }

  init();
})();
