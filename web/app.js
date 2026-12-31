(function () {
  'use strict';

  const core = window.HoneyCore;
  const { createApp } = Vue;
  const DRAFT_KEY = 'honey-studio-draft-v1';
  const UID_KEY = 'honey-studio-uid';
  const PASSWORD_KEY = 'honey-studio-password';
  const DATA_FILES = {
    avatars: 'avatars.json',
    relics: 'relics.json',
    lightcones: 'lightcones.json',
    textmaps: 'textmaps.json',
    paths: 'paths.json',
    elements: 'elements.json',
    statProperties: 'stat-properties.json',
    relicMainAffixes: 'relic-main-affixes.json',
    relicSubAffixes: 'relic-sub-affixes.json',
    relicSets: 'relic-sets.json',
    exRanks: 'ex-ranks.json',
  };

  const svg = inner =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const ICONS = {
    overview: svg('<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>'),
    lightcone: svg('<path d="M12 3.2 14.8 9l6.2.8-4.6 4.3 1.2 6.2L12 17.3 6.4 20.3l1.2-6.2L3 9.8 9.2 9z"/>'),
    relic: svg('<path d="M12 3 19 6v5.8c0 4.4-2.8 7.5-7 9.2-4.2-1.7-7-4.8-7-9.2V6z"/><path d="M9.2 11.8 11.2 14l3.8-4"/>'),
    trace: svg('<path d="m12 3 1.1 4.2L17 9l-3.9 1.6L12 15l-1.1-4.4L7 9l3.9-1.8z"/><path d="m18.5 14 .55 2.1L21 17l-1.95.85L18.5 20l-.55-2.15L16 17l1.95-.9z"/><path d="m5 3.5.6 2.1L7.6 6.5 5.6 7.2 5 9.5l-.6-2.3-2-.7 2-.9z"/>'),
    eidolon: svg('<path d="M12 3.5 14.4 8l5 .7-3.7 3.5.9 5-4.6-2.4-4.6 2.4.9-5L4.6 8.7l5-.7z"/><circle cx="12" cy="11.5" r="1.8"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    upload: svg('<path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5"/><path d="M4 16v3.2A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8V16"/>'),
    download: svg('<path d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5"/><path d="M4 16v3.2A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8V16"/>'),
    link: svg('<path d="M10 14a4.8 4.8 0 0 0 6.8 0l2.7-2.7a4.8 4.8 0 0 0-6.8-6.8L11.4 5.8"/><path d="M14 10a4.8 4.8 0 0 0-6.8 0l-2.7 2.7a4.8 4.8 0 0 0 6.8 6.8l1.3-1.3"/>'),
    unlink: svg('<path d="M9.5 14.5 6 18M14.5 9.5 18 6M4 4l4 4m8 8 4 4M16 4l4 4M4 16l4 4"/>'),
    search: svg('<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>'),
    x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    refresh: svg('<path d="M20 11a8 8 0 0 0-14.5-4.4L4 8"/><path d="M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.5 4.4L20 16"/><path d="M20 20v-4h-4"/>'),
    check: svg('<path d="m5 12.5 4.4 4.4L19 7.2"/>'),
    trash: svg('<path d="M4 7h16M9.5 7V4.8h5V7M6.5 7l.8 12.2A1.8 1.8 0 0 0 9.1 21h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7"/><path d="M10 11v6M14 11v6"/>'),
    edit: svg('<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14 7 3 3"/>'),
    chevron: svg('<path d="m7 10 5 5 5-5"/>'),
    alert: svg('<path d="M12 3.5 21.2 19H2.8z"/><path d="M12 9v4.8M12 16.7v.2"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.2v.2"/>'),
    server: svg('<rect x="4" y="4" width="16" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="16" height="6.5" rx="1.8"/><path d="M7.2 7.2h.2M7.2 16.8h.2M11 7.2h5.5M11 16.8h5.5"/>'),
    sparkles: svg('<path d="m12 3 1.2 4.6L18 9l-4.8 1.4L12 15l-1.2-4.6L6 9l4.8-1.4z"/><path d="m19 15 .6 2.1L21.5 18l-1.9.9L19 21l-.6-2.1L16.5 18l1.9-.9z"/><path d="m5 15 .5 1.6L7 17.2l-1.5.7L5 19.5l-.5-1.6L3 17.2l1.5-.6z"/>'),
    file: svg('<path d="M6 3.5h7l5 5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1z"/><path d="M13 3.5V9h5"/><path d="M8 13h7M8 17h5"/>'),
    save: svg('<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>'),
    sliders: svg('<path d="M5 7h14M5 17h14M9 4v6M15 14v6"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>'),
    arrowLeft: svg('<path d="m14.5 6-6 6 6 6"/>'),
    arrowRight: svg('<path d="m9.5 6 6 6-6 6"/>'),
    user: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
    star: svg('<path d="m12 3.5 2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.9l6-.9z"/>'),
    shield: svg('<path d="M12 3 19 6v5.8c0 4.4-2.8 7.5-7 9.2-4.2-1.7-7-4.8-7-9.2V6z"/>'),
    cloud: svg('<path d="M7 18.5h10.2a4 4 0 0 0 .8-7.9A6 6 0 0 0 6.6 9a4.8 4.8 0 0 0 .4 9.5z"/>'),
    external: svg('<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v5.2a1.8 1.8 0 0 1-1.8 1.8H5.8A1.8 1.8 0 0 1 4 18.2V7.8A1.8 1.8 0 0 1 5.8 6H11"/>'),
  };

  const TABS = [
    { id: 'overview', label: '角色', icon: 'user' },
    { id: 'lightcone', label: '光锥', icon: 'lightcone' },
    { id: 'relic', label: '遗器', icon: 'relic' },
    { id: 'trace', label: '行迹', icon: 'trace' },
    { id: 'eidolon', label: '星魂', icon: 'eidolon' },
  ];

  async function parseResponse(response) {
    const text = await response.text();
    let payload = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!response.ok || (payload && payload.ok === false)) {
      const message =
        (payload && (payload.error || payload.message)) ||
        `请求失败（HTTP ${response.status}）`;
      throw new Error(message);
    }
    return payload;
  }

  async function apiGet(path) {
    const response = await fetch(path, { cache: 'no-store' });
    return parseResponse(response);
  }

  async function apiPost(path, body) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return parseResponse(response);
  }

  function downloadJsonFile(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  const AppImg = {
    props: {
      src: { type: String, default: '' },
      alt: { type: String, default: '' },
      fallback: { type: String, default: '' },
      loading: { type: String, default: 'lazy' },
    },
    data() {
      return { current: '', stage: 0 };
    },
    watch: {
      src: {
        immediate: true,
        handler(value) {
          this.stage = 0;
          this.current = value || this.fallback || core.PLACEHOLDER;
        },
      },
    },
    methods: {
      onError() {
        if (this.stage === 0 && typeof this.current === 'string' && this.current.startsWith('/assets/')) {
          this.stage = 1;
          this.current = core.CDN_ASSET_BASE + this.current.slice('/assets/'.length);
          return;
        }
        if (this.stage < 2 && this.fallback && this.current !== this.fallback) {
          this.stage = 2;
          this.current = this.fallback;
          return;
        }
        if (this.current !== core.PLACEHOLDER) {
          this.stage = 3;
          this.current = core.PLACEHOLDER;
        }
      },
    },
    template: '<span class="app-img"><img :src="current" :alt="alt" :loading="loading" @error="onError"></span>',
  };

  const app = createApp({
    data() {
      return {
        core: Vue.markRaw(core),
        icons: ICONS,
        tabs: TABS,
        outerSlots: core.OUTER_SLOTS,
        innerSlots: core.INNER_SLOTS,
        slotDefs: core.SLOT_DEFS,
        promoLabels: core.PROMO_LABELS,
        rarityColors: core.RARITY_COLORS,
        elementColors: core.ELEMENT_COLORS,
        catalog: null,
        ready: false,
        loadError: '',
        info: {
          catalog_version: '',
          march7th_url: 'http://127.0.0.1:21000',
          server_online: false,
          accounts: [],
          ppSR_sample_available: false,
        },
        db: { avatars: {}, relics: [], lightcones: [], battle_config: null },
        ui: {
          activeId: null,
          tab: 'overview',
          modal: null,
          toasts: [],
          toastSeq: 0,
        },
        connection: { url: 'http://127.0.0.1:21000', uid: '', password: '', connected: false },
        connectForm: { url: '', uid: '', password: '', busy: false, error: '' },
        addPicker: { search: '', element: '全部', path: '全部' },
        lcPicker: { search: '', path: '全部', rarity: '全部' },
        uidImport: {
          uid: '',
          loading: false,
          error: '',
          player: null,
          characters: [],
          selected: {},
          loaded: false,
        },
        relicDraft: null,
        quick: { outerSet: '', innerSet: '', level: 15, keepSubs: true, error: '' },
        sync: { busy: false, error: '', allowEmpty: false },
        sourceLabel: '',
        savedAt: null,
        dirty: false,
        suppressSave: false,
        lastUid: '',
        saveTimer: null,
        infoTimer: null,
        refreshingInfo: false,
        maxLevelNumber: 80,
      };
    },

    computed: {
      rosterIds() {
        if (!this.catalog) return [];
        const present = new Set(Object.keys(this.db.avatars));
        const ordered = this.catalog.avatarList.filter(a => present.has(String(a.id))).map(a => String(a.id));
        for (const id of present) {
          if (!ordered.includes(id)) ordered.push(id);
        }
        return ordered;
      },
      rosterEntries() {
        return this.rosterIds.map(id => {
          const entry = this.db.avatars[id];
          const meta = this.avatarMetaOf(id);
          return {
            id,
            entry,
            meta,
            name: meta ? meta.nameText : `角色 ${id}`,
            icon: meta ? meta.icon : '',
            fallback: meta ? meta.icon : '',
          };
        });
      },
      activeEntry() {
        return this.ui.activeId !== null ? this.db.avatars[String(this.ui.activeId)] || null : null;
      },
      activeMeta() {
        if (!this.activeEntry) return null;
        return this.avatarMetaOf(this.activeEntry.avatar_id);
      },
      activeAvatarName() {
        return this.activeMeta ? this.activeMeta.nameText : '未选择角色';
      },
      activePathName() {
        return this.activeMeta ? this.activeMeta.pathName : '';
      },
      activeElementName() {
        return this.activeMeta ? this.activeMeta.elementName : '';
      },
      activeElementColor() {
        return (this.activeMeta && this.elementColors[this.activeMeta.element]) || '#d9b67a';
      },
      activeRelics() {
        return this.activeEntry ? core.activeAvatarRelics(this.catalog, this.db, this.activeEntry.avatar_id) : [];
      },
      activeRelicMap() {
        const map = {};
        for (const relic of this.activeRelics) {
          const type = core.relicSlotType(this.catalog, relic);
          if (type) map[type] = relic;
        }
        return map;
      },
      activeLightcone() {
        return this.activeEntry ? core.lightconeEntryForAvatar(this.db, this.activeEntry.avatar_id) : null;
      },
      activeLightconeMeta() {
        return this.activeLightcone ? this.catalog.lightcones[String(this.activeLightcone.item_id)] || null : null;
      },
      activeLightconeMatches() {
        return Boolean(this.activeLightconeMeta && this.activeMeta && this.activeLightconeMeta.path === this.activeMeta.path);
      },
      activeSetBonuses() {
        return core.activeSetBonuses(this.catalog, this.activeRelics);
      },
      activeSetBonusesView() {
        return this.activeSetBonuses.map(item => ({
          setId: item.setId,
          name: item.set.nameText,
          icon: item.set.icon,
          count: item.count,
          bonuses: item.bonuses.map(bonus => ({
            pieces: bonus.pieces,
            descHtml: core.formatGameText(
              core.textOf(this.catalog, bonus.data.desc),
              (bonus.data.properties || []).map(property => property.value)
            ),
          })),
        }));
      },
      stats() {
        return this.activeEntry
          ? core.calcStatsFor(this.catalog, this.activeEntry, this.activeRelics, this.db.lightcones)
          : core.calcStatsFor(this.catalog, null, [], []);
      },
      mainStatsView() {
        const s = this.stats;
        const base = [
          ['HPDelta', '生命值', s.HPDelta, core.mainStatFormat('HPDelta', s.HPDelta)],
          ['AttackDelta', '攻击力', s.AttackDelta, core.mainStatFormat('AttackDelta', s.AttackDelta)],
          ['DefenceDelta', '防御力', s.DefenceDelta, core.mainStatFormat('DefenceDelta', s.DefenceDelta)],
          ['SpeedDelta', '速度', s.SpeedDelta, core.mainStatFormat('SpeedDelta', s.SpeedDelta)],
          ['CriticalChanceBase', '暴击率', s.CriticalChanceBase, core.mainStatFormat('CriticalChanceBase', s.CriticalChanceBase)],
          ['CriticalDamageBase', '暴击伤害', s.CriticalDamageBase, core.mainStatFormat('CriticalDamageBase', s.CriticalDamageBase)],
        ];
        return base.map(([prop, label, raw, display]) => ({
          prop,
          label,
          display,
          icon: this.statIcon(prop),
        }));
      },
      extraStatsView() {
        const s = this.stats;
        return [
          { prop: 'BreakDamageAddedRatioBase', label: '击破特攻', display: core.mainStatFormat('BreakDamageAddedRatioBase', s.BreakDamageAddedRatioBase), icon: this.statIcon('BreakDamageAddedRatioBase') },
          { prop: 'StatusProbabilityBase', label: '效果命中', display: core.mainStatFormat('StatusProbabilityBase', s.StatusProbabilityBase), icon: this.statIcon('StatusProbabilityBase') },
          { prop: 'StatusResistanceBase', label: '效果抵抗', display: core.mainStatFormat('StatusResistanceBase', s.StatusResistanceBase), icon: this.statIcon('StatusResistanceBase') },
          { prop: 'SPRatioBase', label: '能量恢复效率', display: core.mainStatFormat('SPRatioBase', s.SPRatioBase + 1), icon: this.statIcon('SPRatioBase') },
        ];
      },
      enhancedActive() {
        return core.isEnhancedEntry(this.activeEntry, this.activeMeta);
      },
      maxPromotion() {
        return this.activeMeta ? core.maxPromotionOf(this.activeMeta) : 6;
      },
      promotionOptions() {
        return Array.from({ length: this.maxPromotion + 1 }, (_, index) => ({
          value: index,
          label: (core.PROMO_LABELS[index] || `晋阶 ${index}`) + (index > 0 ? '' : ''),
        }));
      },
      traceGroupsView() {
        return core.traceGroups(this.catalog, this.activeEntry);
      },
      eidolons() {
        return core.eidolonsFor(this.catalog, this.activeEntry);
      },
      exRanks() {
        return core.exRanksFor(this.catalog, this.activeEntry);
      },
      lightconeDescHtml() {
        if (!this.activeLightcone || !this.activeLightconeMeta) return '';
        const rank = Math.max(1, Number(this.activeLightcone.rank) || 1);
        const params = (this.activeLightconeMeta.rank && this.activeLightconeMeta.rank.params && this.activeLightconeMeta.rank.params[rank - 1]) || [];
        return core.formatGameText(core.textOf(this.catalog, this.activeLightconeMeta.rank.desc), params);
      },
      lightconeRankProps() {
        if (!this.activeLightcone || !this.activeLightconeMeta) return [];
        const rank = Math.max(1, Number(this.activeLightcone.rank) || 1);
        const props =
          (this.activeLightconeMeta.rank &&
            Array.isArray(this.activeLightconeMeta.rank.properties) &&
            this.activeLightconeMeta.rank.properties[rank - 1]) ||
          [];
        return props.map(item => ({
          label: core.statName(this.catalog, item.type),
          value: core.formatStatValue(item.type, item.value),
          icon: this.statIcon(item.type),
        }));
      },
      filteredAddAvatars() {
        if (!this.catalog) return [];
        const query = this.addPicker.search.trim().toLowerCase();
        return this.catalog.avatarList.filter(avatar => {
          if (this.addPicker.element !== '全部' && avatar.element !== this.addPicker.element) return false;
          if (this.addPicker.path !== '全部' && avatar.path !== this.addPicker.path) return false;
          if (!query) return true;
          return (
            String(avatar.id).includes(query) ||
            avatar.nameText.toLowerCase().includes(query) ||
            String(avatar.tag || '').toLowerCase().includes(query) ||
            avatar.pathName.toLowerCase().includes(query) ||
            avatar.elementName.toLowerCase().includes(query)
          );
        });
      },
      filteredLightcones() {
        if (!this.catalog) return [];
        const query = this.lcPicker.search.trim().toLowerCase();
        return this.catalog.lightconeList.filter(lc => {
          if (this.lcPicker.path !== '全部' && lc.path !== this.lcPicker.path) return false;
          if (this.lcPicker.rarity !== '全部' && String(lc.rarity) !== String(this.lcPicker.rarity)) return false;
          if (!query) return true;
          return (
            String(lc.id).includes(query) ||
            lc.nameText.toLowerCase().includes(query) ||
            lc.pathName.toLowerCase().includes(query)
          );
        });
      },
      draftSlotType() {
        return (this.relicDraft && this.relicDraft.__slot) || '';
      },
      draftPiece() {
        if (!this.relicDraft || !this.relicDraft.relic_id) return null;
        return this.catalog.relics[String(this.relicDraft.relic_id)] || null;
      },
      draftMainOptions() {
        if (!this.draftPiece) return [];
        return Object.values(core.mainAffixMeta(this.catalog, this.draftPiece) || {});
      },
      draftSubAffixAll() {
        if (!this.draftPiece) return [];
        return Object.values(core.subAffixMeta(this.catalog, this.draftPiece) || {});
      },
      draftSetOptions() {
        return this.draftSlotType ? this.relicSetsForSlot(this.draftSlotType) : [];
      },
      draftExisting() {
        if (!this.activeEntry || !this.draftSlotType) return null;
        return core.relicEntryForSlot(
          this.catalog,
          this.db,
          this.activeEntry.avatar_id,
          this.draftSlotType
        );
      },
      syncCounts() {
        return {
          avatars: Object.keys(this.db.avatars).length,
          relics: this.db.relics.length,
          lightcones: this.db.lightcones.length,
        };
      },
      uidSelectedCount() {
        return Object.keys(this.uidImport.selected).filter(key => this.uidImport.selected[key]).length;
      },
      anyModalOpen() {
        return Boolean(this.ui.modal);
      },
      connectButtonLabel() {
        return this.connection.connected ? `已连接 · UID ${this.connection.uid}` : '连接游戏';
      },
    },

    watch: {
      db: {
        deep: true,
        handler() {
          if (!this.ready || this.suppressSave) return;
          this.dirty = true;
          this.scheduleSave();
        },
      },
      'ui.activeId'() {
        if (!this.ready || this.suppressSave) return;
        this.scheduleSave();
      },
      'ui.modal'(value) {
        document.body.classList.toggle('modal-open', Boolean(value));
      },
    },

    async mounted() {
      window.addEventListener('keydown', this.onKeydown);
      this.infoTimer = setInterval(() => this.refreshInfo(true), 20000);
      await this.loadAll();
    },

    beforeUnmount() {
      window.removeEventListener('keydown', this.onKeydown);
      clearInterval(this.infoTimer);
      clearTimeout(this.saveTimer);
      this.saveDraftNow();
      document.body.classList.remove('modal-open');
    },

    methods: {
      /* ---------- boot / persistence ---------- */
      async loadAll() {
        try {
          const entries = Object.entries(DATA_FILES);
          const infoPromise = fetch('/api/info', { cache: 'no-store' }).then(response => response.json());
          const dataPromise = Promise.all(
            entries.map(([, file]) =>
              fetch(`/data/${file}`, { cache: 'no-store' }).then(response => {
                if (!response.ok) throw new Error(`资料文件加载失败：${file}`);
                return response.json();
              })
            )
          );
          const [info, values] = await Promise.all([infoPromise, dataPromise]);
          const raw = {};
          entries.forEach(([key], index) => {
            raw[key] = values[index];
          });
          this.catalog = Vue.markRaw(core.buildCatalog(raw));
          this.info = Object.assign(this.info, info);
          this.lastUid = localStorage.getItem(UID_KEY) || '';
          const demoMode = new URLSearchParams(window.location.search).has('demo');
          let draft = null;
          if (!demoMode) {
            try {
              draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
            } catch {
              draft = null;
            }
          }
          const storedPassword = sessionStorage.getItem(PASSWORD_KEY) || '';
          this.suppressSave = true;
          this.db = core.normalizeDb(
            this.catalog,
            draft && draft.db ? draft.db : { avatars: {}, relics: [], lightcones: [], battle_config: null }
          );
          this.sourceLabel = (draft && draft.sourceLabel) || '';
          this.savedAt = (draft && draft.savedAt) || null;
          const availableIds = Object.keys(this.db.avatars);
          const desired = draft && draft.activeId !== null && draft.activeId !== undefined ? String(draft.activeId) : '';
          this.ui.activeId = desired && availableIds.includes(desired) ? desired : availableIds[0] || null;
          this.connection.url = this.info.march7th_url || 'http://127.0.0.1:21000';
          if (this.lastUid) this.connection.uid = String(this.lastUid);
          if (storedPassword && this.connection.uid) {
            this.connection.password = storedPassword;
            this.connection.connected = true;
          }
          this.ready = true;
          this.dirty = false;
          await this.$nextTick();
          this.suppressSave = false;
          if (demoMode) {
            try {
              const sample = await apiGet('/api/ppsr/sample');
              if (sample && sample.ok) {
                this.applyDatabase(sample.data, 'ppSR 示例配置');
              }
            } catch (error) {
              console.warn('demo sample unavailable', error);
              this.toast('示例配置不可用，已进入空白编辑器。', 'info');
            }
          }
        } catch (error) {
          console.error(error);
          this.loadError = error.message || String(error);
          this.ready = true;
        }
      },
      scheduleSave() {
        if (!this.ready || this.suppressSave || !this.catalog) return;
        clearTimeout(this.saveTimer);
        this.saveTimer = setTimeout(() => this.saveDraftNow(), 350);
      },
      saveDraftNow() {
        if (!this.catalog) return;
        try {
          const now = Date.now();
          localStorage.setItem(
            DRAFT_KEY,
            JSON.stringify({
              db: this.db,
              activeId: this.ui.activeId,
              sourceLabel: this.sourceLabel,
              savedAt: now,
            })
          );
          this.savedAt = now;
        } catch (error) {
          console.warn('草稿保存失败', error);
        }
      },
      applyDatabase(raw, label) {
        this.suppressSave = true;
        this.db = core.normalizeDb(this.catalog, raw);
        this.sourceLabel = label || '';
        const ids = Object.keys(this.db.avatars);
        if (!this.ui.activeId || !this.db.avatars[String(this.ui.activeId)]) {
          this.ui.activeId = ids[0] || null;
        }
        this.ui.tab = 'overview';
        this.dirty = false;
        this.$nextTick(() => {
          this.suppressSave = false;
          this.saveDraftNow();
        });
      },
      async refreshInfo(silent = false) {
        if (this.refreshingInfo) return;
        this.refreshingInfo = true;
        try {
          const info = await apiGet('/api/info');
          this.info = Object.assign(this.info, info);
          if (!this.connection.url) this.connection.url = this.info.march7th_url;
        } catch (error) {
          if (!silent) console.warn('info refresh failed', error);
        } finally {
          this.refreshingInfo = false;
        }
      },
      formatSavedAt(timestamp) {
        if (!timestamp) return '尚未保存';
        try {
          return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false });
        } catch {
          return '';
        }
      },
      onKeydown(event) {
        if (event.key !== 'Escape' || !this.ui.modal) return;
        if (this.connectForm.busy || this.sync.busy) return;
        this.closeModal();
      },

      /* ---------- toasts / modal ---------- */
      toast(message, type = 'info') {
        const id = ++this.ui.toastSeq;
        this.ui.toasts.push({ id, message, type });
        setTimeout(() => this.removeToast(id), type === 'error' ? 5200 : 3200);
      },
      removeToast(id) {
        this.ui.toasts = this.ui.toasts.filter(item => item.id !== id);
      },
      closeModal() {
        if (this.connectForm.busy || this.sync.busy) return;
        this.ui.modal = null;
        this.relicDraft = null;
      },
      openHelp() {
        this.ui.modal = 'help';
      },

      /* ---------- catalog helpers ---------- */
      avatarMetaOf(id) {
        return (this.catalog && this.catalog.avatars[String(id)]) || null;
      },
      statIcon(prop) {
        return (this.catalog && this.catalog.statIcons[prop]) || core.PLACEHOLDER;
      },
      statName(prop) {
        return core.statName(this.catalog, prop);
      },
      statValue(prop, value) {
        return core.formatStatValue(prop, value);
      },
      text(value) {
        return core.textOf(this.catalog, value);
      },
      setBonusLine(item) {
        return core.formatGameText(core.textOf(this.catalog, item.desc), []);
      },
      setIconForRelic(relic) {
        const piece = relic ? this.catalog.relics[String(relic.relic_id)] : null;
        const set = piece ? this.catalog.relicSets[String(piece.set_id)] : null;
        return (set && set.icon) || core.PLACEHOLDER;
      },
      relicName(relic) {
        const piece = relic ? this.catalog.relics[String(relic.relic_id)] : null;
        return piece ? piece.nameText : '';
      },
      relicPiece(relic) {
        return (relic && this.catalog.relics[String(relic.relic_id)]) || null;
      },
      relicMainInfo(relic) {
        const piece = this.relicPiece(relic);
        if (!piece) return { name: '', value: '', icon: core.PLACEHOLDER };
        const meta = core.mainAffixMeta(this.catalog, piece)[String(relic.main_affix_id)];
        if (!meta) return { name: '', value: '', icon: core.PLACEHOLDER };
        return {
          name: core.statName(this.catalog, meta.property),
          value: core.formatStatValue(
            meta.property,
            (Number(meta.base) || 0) + (Number(meta.step) || 0) * (Number(relic.level) || 0)
          ),
          icon: this.statIcon(meta.property),
        };
      },
      relicSubList(relic) {
        const piece = this.relicPiece(relic);
        if (!piece) return [];
        const group = core.subAffixMeta(this.catalog, piece);
        return (relic.sub_affixes || [])
          .map(sub => {
            const meta = group[String(sub.sub_affix_id)];
            if (!meta) return null;
            return {
              name: core.statName(this.catalog, meta.property),
              value: core.formatStatValue(
                meta.property,
                core.subAffixValue(this.catalog, piece, sub)
              ),
              prop: meta.property,
            };
          })
          .filter(Boolean);
      },
      relicSetNameFor(relic) {
        const piece = relic ? this.catalog.relics[String(relic.relic_id)] : null;
        return piece ? core.setName(this.catalog, piece.set_id) : '';
      },
      slotLabel(type) {
        return (core.SLOT_MAP[type] && core.SLOT_MAP[type].label) || type;
      },
      pathIcon(id) {
        const item = this.catalog.paths[id];
        return (item && item.icon) || core.PLACEHOLDER;
      },
      elementIcon(id) {
        const item = this.catalog.elements[id];
        return (item && item.icon) || core.PLACEHOLDER;
      },
      archetypeLabel(meta) {
        if (!meta) return '';
        return `${meta.pathName} · ${meta.elementName}`;
      },
      rarityStars(rarity) {
        return '★'.repeat(Number(rarity) || 0);
      },

      /* ---------- roster / avatar ---------- */
      selectAvatar(id) {
        this.ui.activeId = String(id);
        this.focusActiveRoster();
      },
      focusActiveRoster() {
        this.$nextTick(() => {
          const holder = this.$refs.rosterScroll;
          if (!holder) return;
          const active = holder.querySelector('.roster-item.active');
          if (active) active.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        });
      },
      onRosterWheel(event) {
        const holder = this.$refs.rosterScroll;
        if (!holder) return;
        if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
          event.preventDefault();
          holder.scrollLeft += event.deltaY;
        }
      },
      setTab(tab) {
        this.ui.tab = tab;
      },
      openAddPicker() {
        this.addPicker = { search: '', element: '全部', path: '全部' };
        this.ui.modal = 'add';
      },
      addFromPicker(avatar) {
        const id = String(avatar.id);
        if (!this.db.avatars[id]) {
          const entry = core.makeNewAvatar(this.catalog, avatar.id);
          if (!entry) return;
          this.db.avatars[id] = entry;
        }
        this.ui.activeId = id;
        this.ui.tab = 'overview';
        this.ui.modal = null;
        this.focusActiveRoster();
        this.toast(`已加入 ${avatar.nameText}，可以直接开始配装。`, 'success');
      },
      removeActiveAvatar() {
        if (!this.activeEntry) return;
        const id = String(this.activeEntry.avatar_id);
        const name = this.activeAvatarName;
        if (!window.confirm(`从编辑器配置中移除「${name}」？\n\n只会移除当前编辑器里的角色、光锥与遗器配置，不会立刻删除游戏内的账号角色；同步后游戏角色本身仍会保留。`)) return;
        delete this.db.avatars[id];
        this.db.relics = this.db.relics.filter(item => Number(item.equip_avatar) !== Number(id));
        this.db.lightcones = this.db.lightcones.filter(item => Number(item.equip_avatar) !== Number(id));
        const remaining = this.rosterIds;
        this.ui.activeId = remaining[0] || null;
        this.ui.tab = 'overview';
        this.toast(`已从配置中移除 ${name}`);
      },
      maxLevel() {
        if (!this.activeEntry) return;
        this.activeEntry.level = 80;
        this.activeEntry.promotion = this.maxPromotion;
      },
      clampActiveEntry() {
        if (!this.activeEntry) return;
        this.activeEntry.level = core.clamp(this.activeEntry.level, 1, 80, 80);
        this.activeEntry.promotion = core.clamp(this.activeEntry.promotion, 0, this.maxPromotion, 0);
        this.activeEntry.data.rank = core.clamp(this.activeEntry.data.rank, 0, 6, 0);
      },
      setRank(rank) {
        if (!this.activeEntry) return;
        this.activeEntry.data.rank = core.clamp(rank, 0, 6, 0);
      },
      toggleExRank(exRank) {
        if (!this.activeEntry || !exRank) return;
        const id = Number(exRank.id);
        const current = Array.isArray(this.activeEntry.data.ex_rank_id_list)
          ? this.activeEntry.data.ex_rank_id_list.map(Number)
          : [];
        const enabled = current.includes(id);
        const next = enabled ? current.filter(value => value !== id) : [...current, id];
        if (next.length) this.activeEntry.data.ex_rank_id_list = next;
        else delete this.activeEntry.data.ex_rank_id_list;
        this.toast(
          enabled
            ? `已取消奇缘星魂「${exRank.name || exRank.nameHtml || ''}」`
            : `已启用奇缘星魂「${exRank.name || exRank.nameHtml || ''}」`,
          'success'
        );
      },
      setTraceLevel(item, raw) {
        if (!this.activeEntry) return;
        const level = core.clamp(raw, 0, item.maxLevel || 1, 0);
        if (level <= 0) {
          delete this.activeEntry.data.skills[String(item.id)];
        } else {
          this.activeEntry.data.skills[String(item.id)] = level;
        }
      },
      maxAllTraces() {
        if (!this.activeEntry) return;
        const tree = core.getTree(this.activeMeta, this.enhancedActive);
        let count = 0;
        for (const node of Object.values(tree)) {
          this.activeEntry.data.skills[String(node.id)] = node.max_level > 1 ? node.max_level : 1;
          count++;
        }
        this.toast(`已将 ${count} 个行迹节点设置为最高等级`, 'success');
      },
      oneClickMax() {
        if (!this.activeEntry) return;
        if (
          !window.confirm(
            `一键拉满「${this.activeAvatarName}」？\n\n会设置为：等级 80 / 晋阶 ${this.maxPromotion} / 星魂 6 / 行迹全部最高。若已装备光锥，也会把光锥升到 80 级、最高晋阶与最高叠影。\n\n不会自动修改遗器。`
          )
        )
          return;
        this.activeEntry.level = 80;
        this.activeEntry.promotion = this.maxPromotion;
        this.activeEntry.data.rank = 6;
        const tree = core.getTree(this.activeMeta, this.enhancedActive);
        for (const node of Object.values(tree)) {
          this.activeEntry.data.skills[String(node.id)] = node.max_level > 1 ? node.max_level : 1;
        }
        const lc = this.activeLightcone;
        if (lc && this.activeLightconeMeta) {
          lc.level = 80;
          lc.promotion = this.activeLightconeMeta.maxPromotion;
          lc.rank = this.activeLightconeMeta.maxRank;
        }
        this.toast('角色已拉满，记得同步到游戏。', 'success');
      },

      /* ---------- light cone ---------- */
      openLightconePicker() {
        this.lcPicker = { search: '', path: (this.activeMeta && this.activeMeta.path) || '全部', rarity: '全部' };
        this.ui.modal = 'lightcone';
      },
      selectLightcone(lc) {
        if (!this.activeEntry) return;
        const avatarId = Number(this.activeEntry.avatar_id);
        const existingIndex = this.db.lightcones.findIndex(item => Number(item.equip_avatar) === avatarId);
        if (existingIndex >= 0 && Number(this.db.lightcones[existingIndex].item_id) === Number(lc.id)) {
          this.ui.modal = null;
          return;
        }
        const entry = {
          level: 80,
          item_id: Number(lc.id),
          rank: 1,
          promotion: lc.maxPromotion,
          equip_avatar: avatarId,
          internal_uid: core.nextUid(this.db),
        };
        if (existingIndex >= 0) {
          this.db.lightcones.splice(existingIndex, 1, entry);
          for (let index = this.db.lightcones.length - 1; index >= 0; index--) {
            if (index !== existingIndex && Number(this.db.lightcones[index].equip_avatar) === avatarId) {
              this.db.lightcones.splice(index, 1);
            }
          }
        } else {
          this.db.lightcones.push(entry);
        }
        this.ui.modal = null;
        this.toast(`已装备「${lc.nameText}」`, 'success');
      },
      unequipLightcone() {
        if (!this.activeLightcone) return;
        if (!window.confirm(`卸下「${this.activeLightconeMeta ? this.activeLightconeMeta.nameText : '当前光锥'}」？`)) return;
        this.db.lightcones = this.db.lightcones.filter(
          item => Number(item.equip_avatar) !== Number(this.activeEntry.avatar_id)
        );
        this.toast('已卸下光锥');
      },
      lightconeMax() {
        if (!this.activeLightcone || !this.activeLightconeMeta) return;
        this.activeLightcone.level = 80;
        this.activeLightcone.promotion = this.activeLightconeMeta.maxPromotion;
        this.activeLightcone.rank = this.activeLightconeMeta.maxRank;
        this.toast('光锥已升到当前上限', 'success');
      },
      clampLightcone() {
        if (!this.activeLightcone || !this.activeLightconeMeta) return;
        this.activeLightcone.level = core.clamp(this.activeLightcone.level, 1, 80, 80);
        this.activeLightcone.promotion = core.clamp(this.activeLightcone.promotion, 0, this.activeLightconeMeta.maxPromotion, 0);
        this.activeLightcone.rank = core.clamp(this.activeLightcone.rank, 1, this.activeLightconeMeta.maxRank, 1);
      },

      /* ---------- relics ---------- */
      openRelicEditor(slotType) {
        const existing = core.relicEntryForSlot(this.catalog, this.db, this.activeEntry.avatar_id, slotType);
        if (existing) {
          this.relicDraft = core.deepClone(existing);
          this.relicDraft.__slot = slotType;
          this.relicDraft.__setId = String(existing.relic_set_id || '');
        } else {
          this.relicDraft = {
            internal_uid: core.nextUid(this.db),
            equip_avatar: Number(this.activeEntry.avatar_id),
            level: 15,
            main_affix_id: 0,
            relic_id: 0,
            relic_set_id: 0,
            sub_affixes: [],
            __slot: slotType,
            __setId: '',
          };
        }
        this.ui.modal = 'relic';
      },
      relicSetsForSlot(slotType) {
        return ['HEAD', 'HAND', 'BODY', 'FOOT'].includes(slotType) ? this.catalog.outerSets : this.catalog.innerSets;
      },
      onRelicSetChange(rawSetId) {
        if (!this.relicDraft) return;
        const setId = Number(rawSetId);
        if (!setId) {
          this.relicDraft.__setId = '';
          this.relicDraft.relic_id = 0;
          this.relicDraft.relic_set_id = 0;
          this.relicDraft.main_affix_id = 0;
          this.relicDraft.sub_affixes = [];
          return;
        }
        const piece = this.catalog.bestRelicBySetSlot[`${setId}:${this.relicDraft.__slot}`];
        if (!piece) return;
        this.relicDraft.__setId = String(setId);
        this.relicDraft.relic_id = piece.id;
        this.relicDraft.relic_set_id = piece.set_id;
        this.relicDraft.level = core.clamp(this.relicDraft.level, 0, piece.max_level, piece.max_level);
        const mainOptions = core.mainAffixMeta(this.catalog, piece) || {};
        if (!mainOptions[String(this.relicDraft.main_affix_id)]) {
          this.relicDraft.main_affix_id = core.defaultMainAffix(
            this.catalog,
            piece,
            this.activeMeta,
            this.relicDraft.__slot
          );
        }
        const subOptions = core.subAffixMeta(this.catalog, piece) || {};
        this.relicDraft.sub_affixes = (this.relicDraft.sub_affixes || [])
          .filter(sub => subOptions[String(sub.sub_affix_id)])
          .slice(0, 4);
      },
      clampRelicDraft() {
        if (!this.relicDraft || !this.draftPiece) return;
        this.relicDraft.level = core.clamp(this.relicDraft.level, 0, this.draftPiece.max_level, 0);
      },
      mainStatOptionsForDraft() {
        return this.draftMainOptions.map(item => ({
          id: item.affix_id,
          label:
            core.statName(this.catalog, item.property) +
            (core.isPercentProperty(item.property) ? ' %' : ''),
        }));
      },
      subAffixOptionsForRow(index) {
        if (!this.relicDraft) return [];
        const used = new Set(
          this.relicDraft.sub_affixes
            .filter((_, rowIndex) => rowIndex !== index)
            .map(item => Number(item.sub_affix_id))
            .filter(id => id > 0)
        );
        const current = Number(this.relicDraft.sub_affixes[index]?.sub_affix_id) || 0;
        return this.draftSubAffixAll
          .filter(item => !used.has(Number(item.affix_id)) || Number(item.affix_id) === current)
          .map(item => ({
            id: item.affix_id,
            label:
              core.statName(this.catalog, item.property) +
              (core.isPercentProperty(item.property) ? ' %' : ''),
          }));
      },
      addSubAffix() {
        if (!this.relicDraft || !this.draftPiece || this.relicDraft.sub_affixes.length >= 4) return;
        const used = new Set(this.relicDraft.sub_affixes.map(item => Number(item.sub_affix_id)));
        const first = this.draftSubAffixAll.find(item => !used.has(Number(item.affix_id)));
        if (!first) return;
        this.relicDraft.sub_affixes.push({ sub_affix_id: Number(first.affix_id), count: 1, step: 0 });
      },
      removeSubAffix(index) {
        if (!this.relicDraft) return;
        this.relicDraft.sub_affixes.splice(index, 1);
      },
      subRowPreview(row) {
        if (!this.draftPiece || !row) return { property: '', name: '', value: '' };
        const meta = core.subAffixMeta(this.catalog, this.draftPiece)[String(row.sub_affix_id)];
        if (!meta) return { property: '', name: '', value: '' };
        return {
          property: meta.property,
          name: core.statName(this.catalog, meta.property),
          value: core.formatStatValue(meta.property, core.subAffixValue(this.catalog, this.draftPiece, row)),
        };
      },
      mainPreview() {
        if (!this.relicDraft || !this.draftPiece) return { name: '', value: '' };
        const meta = core.mainAffixMeta(this.catalog, this.draftPiece)[String(this.relicDraft.main_affix_id)];
        if (!meta) return { name: '', value: '' };
        return {
          name: core.statName(this.catalog, meta.property),
          value: core.formatStatValue(
            meta.property,
            (Number(meta.base) || 0) + (Number(meta.step) || 0) * (Number(this.relicDraft.level) || 0)
          ),
        };
      },
      saveRelicEditor() {
        if (!this.relicDraft || !this.draftPiece) {
          this.toast('请先选择遗器套装', 'error');
          return;
        }
        const piece = this.draftPiece;
        const mainOptions = core.mainAffixMeta(this.catalog, piece) || {};
        if (!mainOptions[String(this.relicDraft.main_affix_id)]) {
          this.toast('请选择有效的主词条', 'error');
          return;
        }
        const subOptions = core.subAffixMeta(this.catalog, piece) || {};
        const seen = new Set();
        const subs = [];
        for (const raw of this.relicDraft.sub_affixes || []) {
          const sid = Number(raw.sub_affix_id);
          if (!sid) continue;
          if (!subOptions[String(sid)]) {
            this.toast('副词条与当前遗器不兼容，请重新选择', 'error');
            return;
          }
          if (seen.has(sid)) {
            this.toast('副词条不能重复，请修改后再保存', 'error');
            return;
          }
          seen.add(sid);
          subs.push({
            sub_affix_id: sid,
            count: core.clamp(raw.count, 1, 6, 1),
            step: core.clamp(raw.step, 0, 5, 0),
          });
        }
        if (subs.length > 4) {
          this.toast('一件遗器最多只能有 4 条副词条', 'error');
          return;
        }
        const existing = core.relicEntryForSlot(
          this.catalog,
          this.db,
          this.activeEntry.avatar_id,
          piece.type
        );
        const clean = {
          internal_uid: existing
            ? existing.internal_uid
            : core.nextUid(this.db),
          equip_avatar: Number(this.activeEntry.avatar_id),
          level: core.clamp(this.relicDraft.level, 0, piece.max_level, 0),
          main_affix_id: Number(this.relicDraft.main_affix_id),
          relic_id: piece.id,
          relic_set_id: piece.set_id,
          sub_affixes: subs,
        };
        if (existing) {
          this.db.relics.splice(this.db.relics.indexOf(existing), 1, clean);
        } else {
          this.db.relics.push(clean);
        }
        this.ui.modal = null;
        this.relicDraft = null;
        this.toast(`已保存 ${this.slotLabel(piece.type)} · ${piece.nameText}`, 'success');
      },
      removeRelicFromDraft() {
        if (!this.relicDraft) return;
        const existing = core.relicEntryForSlot(
          this.catalog,
          this.db,
          this.activeEntry.avatar_id,
          this.relicDraft.__slot
        );
        if (!existing) {
          this.ui.modal = null;
          this.relicDraft = null;
          return;
        }
        if (!window.confirm(`卸下当前角色的${this.slotLabel(this.relicDraft.__slot)}遗器？`)) return;
        this.db.relics.splice(this.db.relics.indexOf(existing), 1);
        this.ui.modal = null;
        this.relicDraft = null;
        this.toast('已卸下遗器');
      },
      openQuickSets() {
        this.quick = { outerSet: '', innerSet: '', level: 15, keepSubs: true, error: '' };
        this.ui.modal = 'quickRelic';
      },
      applyQuickSets() {
        if (!this.activeEntry) return;
        if (!this.quick.outerSet && !this.quick.innerSet) {
          this.quick.error = '至少选择一组要更换的套装。';
          return;
        }
        const avatarId = Number(this.activeEntry.avatar_id);
        const level = core.clamp(this.quick.level, 0, 15, 15);
        const applyGroup = (slots, setId) => {
          if (!setId) return;
          for (const slotType of slots) {
            const existing = core.relicEntryForSlot(this.catalog, this.db, avatarId, slotType);
            const next = core.makeRelicForSlot(
              this.catalog,
              avatarId,
              slotType,
              Number(setId),
              level,
              existing,
              this.quick.keepSubs
            );
            if (!next) continue;
            if (!next.internal_uid) next.internal_uid = core.nextUid(this.db);
            if (existing) {
              this.db.relics.splice(this.db.relics.indexOf(existing), 1, next);
            } else {
              this.db.relics.push(next);
            }
          }
        };
        applyGroup(['HEAD', 'HAND', 'BODY', 'FOOT'], this.quick.outerSet);
        applyGroup(['NECK', 'OBJECT'], this.quick.innerSet);
        this.ui.modal = null;
        this.toast('套装已更换，可点击单件继续微调词条。', 'success');
      },
      clearActiveRelics() {
        if (!this.activeEntry) return;
        if (!window.confirm(`清空「${this.activeAvatarName}」的全部 6 件遗器？\n\n同步后这些遗器会从游戏库存中移除。`)) return;
        const avatarId = Number(this.activeEntry.avatar_id);
        this.db.relics = this.db.relics.filter(item => Number(item.equip_avatar) !== avatarId);
        this.toast('已清空当前角色的遗器');
      },

      /* ---------- connection / server ---------- */
      openConnect() {
        this.connectForm.url = this.connection.url || this.info.march7th_url || 'http://127.0.0.1:21000';
        this.connectForm.uid =
          this.connection.uid ||
          this.lastUid ||
          (this.info.accounts && this.info.accounts.length ? String(this.info.accounts[0].uid) : '');
        this.connectForm.password = this.connection.password || '';
        this.connectForm.error = '';
        this.connectForm.busy = false;
        this.ui.modal = 'connect';
        this.refreshInfo(true);
      },
      useAccountHint(account) {
        this.connectForm.uid = String(account.uid);
      },
      async submitConnect(mode) {
        if (this.connectForm.busy) return;
        const form = this.connectForm;
        form.error = '';
        const uid = String(form.uid || '').trim();
        if (!/^\d+$/.test(uid)) {
          form.error = '请填写数字 UID（例如 10001）。';
          return;
        }
        if (!form.password) {
          form.error = '请填写游戏账号密码。';
          return;
        }
        form.busy = true;
        try {
          const result = await apiPost('/api/march7th/export', {
            uid,
            password: form.password,
            server_url: form.url,
            save_freesr: mode === 'pull',
          });
          this.connection = { url: form.url, uid, password: form.password, connected: true };
          this.lastUid = uid;
          localStorage.setItem(UID_KEY, uid);
          sessionStorage.setItem(PASSWORD_KEY, form.password);
          this.info.server_online = true;
          if (mode === 'pull') {
            const data = result.data;
            const count = Object.keys((data && data.avatars) || {}).length;
            const freesr = result.freesr_file || null;
            const fileNote = freesr
              ? (freesr.error
                  ? ` freesr-data.json 写入失败：${freesr.error}`
                  : (freesr.updated
                      ? ' 已回写 freesr-data.json。'
                      : (freesr.up_to_date ? ' freesr-data.json 已是最新。' : '')))
              : '';
            this.applyDatabase(data, '三月七蜂蜜 · 在线存档');
            this.ui.modal = null;
            this.toast(
              (count ? `已拉取当前存档：${count} 名角色。` : '已连接，但账号里还没有角色；可以从图鉴添加。') + fileNote,
              freesr && freesr.error ? 'error' : (count ? 'success' : 'info')
            );
          } else {
            this.ui.modal = null;
            this.toast('账号验证通过，可以同步当前配置了。', 'success');
          }
        } catch (error) {
          form.error = error.message || String(error);
        } finally {
          form.busy = false;
        }
      },
      disconnect() {
        this.connection = { url: this.connection.url || this.info.march7th_url, uid: '', password: '', connected: false };
        sessionStorage.removeItem(PASSWORD_KEY);
        this.connectForm.password = '';
        this.toast('已断开账号，本地草稿仍然保留。');
      },
      openSyncModal() {
        if (!this.activeEntry) {
          this.toast('当前编辑器里没有角色，先拉取存档或添加角色再同步。', 'error');
          return;
        }
        if (!this.connection.connected || !this.connection.password) {
          this.toast('请先连接账号。若你是导入自己的 JSON，连接时选「仅验证账号」。', 'info');
          this.openConnect();
          return;
        }
        this.sync = { busy: false, error: '', allowEmpty: false };
        this.ui.modal = 'sync';
      },
      async confirmSync() {
        if (this.sync.busy) return;
        const counts = this.syncCounts;
        if (counts.relics + counts.lightcones === 0 && !this.sync.allowEmpty) {
          this.sync.error = '当前没有任何遗器或光锥；如确实要清空游戏内全部装备，请勾选下方确认项。';
          return;
        }
        this.sync.busy = true;
        this.sync.error = '';
        const { uid, password, url } = this.connection;
        try {
          const data = core.buildExportData(this.catalog, this.db);
          const result = await apiPost('/api/march7th/sync', {
            uid,
            password,
            server_url: url,
            data,
            allow_empty_gear: this.sync.allowEmpty,
          });
          this.dirty = false;
          let refreshed = false;
          let freesrInfo = result.freesr_file || null;
          try {
            const fresh = await apiPost('/api/march7th/export', {
              uid,
              password,
              server_url: url,
              save_freesr: true,
            });
            this.applyDatabase(fresh.data, '三月七蜂蜜 · 在线存档');
            if (fresh.freesr_file) freesrInfo = fresh.freesr_file;
            refreshed = true;
          } catch (error) {
            console.warn('sync succeeded but refresh failed', error);
          }
          this.sync.busy = false;
          this.ui.modal = null;
          let toastMessage = refreshed
            ? '同步成功，已从游戏刷新存档。'
            : (result.message || '同步成功；刷新存档失败，可稍后重新连接确认。');
          if (freesrInfo) {
            if (freesrInfo.error) toastMessage += ` freesr-data.json 写入失败：${freesrInfo.error}`;
            else if (freesrInfo.updated) toastMessage += ' 已回写 freesr-data.json。';
            else if (freesrInfo.up_to_date) toastMessage += ' freesr-data.json 已是最新。';
          }
          const exSync = result.ex_sync || null;
          let exSyncFailed = false;
          if (exSync) {
            if (Array.isArray(exSync.errors) && exSync.errors.length) {
              exSyncFailed = true;
              toastMessage += ` 奇缘星魂同步失败：${exSync.errors[0]}`;
            } else if (Array.isArray(exSync.applied) && exSync.applied.length) {
              toastMessage += ` 奇缘星魂已同步 ${exSync.applied.length} 名角色。`;
            }
          }
          this.toast(
            toastMessage,
            (freesrInfo && freesrInfo.error) || exSyncFailed ? 'error' : 'success'
          );
        } catch (error) {
          this.sync.error = error.message || String(error);
          this.sync.busy = false;
        }
      },

      /* ---------- import / export ---------- */
      openImportChooser() {
        this.ui.modal = 'import';
      },
      openUidImport() {
        this.uidImport = {
          uid: '',
          loading: false,
          error: '',
          player: null,
          characters: [],
          selected: {},
          loaded: false,
        };
        this.ui.modal = 'uid';
      },
      backToImportChooser() {
        this.ui.modal = 'import';
      },
      async fetchUidCharacters() {
        const uid = String(this.uidImport.uid || '').trim();
        if (!/^\d{5,12}$/.test(uid)) {
          this.uidImport.error = '请输入正确的正式服 UID（5–12 位数字）';
          return;
        }
        if (this.uidImport.loading) return;
        this.uidImport.loading = true;
        this.uidImport.error = '';
        this.uidImport.characters = [];
        this.uidImport.player = null;
        this.uidImport.selected = {};
        this.uidImport.loaded = false;
        try {
          const result = await apiPost('/api/import/uid', { uid });
          this.uidImport.player = result.player || { uid };
          this.uidImport.characters = Array.isArray(result.characters) ? result.characters : [];
          this.uidImport.loaded = true;
          if (this.uidImport.characters.length) {
            this.toast(`已获取 ${this.uidImport.characters.length} 名角色，选择后导入`, 'success');
          }
        } catch (error) {
          this.uidImport.error = error.message || String(error);
        } finally {
          this.uidImport.loading = false;
        }
      },
      toggleUidCharacter(id) {
        const key = String(id);
        if (this.uidImport.selected[key]) delete this.uidImport.selected[key];
        else this.uidImport.selected[key] = true;
      },
      selectAllUidCharacters() {
        const selected = {};
        for (const character of this.uidImport.characters) selected[String(character.id)] = true;
        this.uidImport.selected = selected;
      },
      clearUidSelection() {
        this.uidImport.selected = {};
      },
      uidCharacterArt(character) {
        const meta = this.catalog && this.catalog.avatars[String(character.id)];
        return (meta && (meta.preview || meta.portrait || meta.icon)) || core.PLACEHOLDER;
      },
      uidCharacterFallback(character) {
        const meta = this.catalog && this.catalog.avatars[String(character.id)];
        return (meta && meta.icon) || core.PLACEHOLDER;
      },
      uidLightconeIcon(character) {
        const entry = character.freesr && character.freesr.lightcone;
        const meta = entry && this.catalog ? this.catalog.lightcones[String(entry.item_id)] : null;
        return (meta && (meta.portrait || meta.icon)) || core.PLACEHOLDER;
      },
      uidLightconeName(character) {
        const entry = character.freesr && character.freesr.lightcone;
        const meta = entry && this.catalog ? this.catalog.lightcones[String(entry.item_id)] : null;
        return (meta && meta.nameText) || (character.lightcone && character.lightcone.name) || '光锥';
      },
      uidRelicIcon(relic) {
        const meta = this.catalog ? this.catalog.relics[String(relic.relic_id)] : null;
        return (meta && meta.icon) || core.PLACEHOLDER;
      },
      uidRelicName(relic) {
        const meta = this.catalog ? this.catalog.relics[String(relic.relic_id)] : null;
        return (meta && meta.nameText) || `遗器 ${relic.relic_id}`;
      },
      importSelectedUidCharacters() {
        const characters = this.uidImport.characters.filter(character => this.uidImport.selected[String(character.id)]);
        if (!characters.length) return;
        const existing = characters
          .filter(character => this.db.avatars[String(character.id)])
          .map(character => character.name);
        if (
          existing.length &&
          !window.confirm(
            `以下角色已存在于当前配置，导入会替换它们的等级、行迹与装备：\n${existing.join('、')}\n\n继续导入？`
          )
        )
          return;
        let imported = 0;
        for (const character of characters) {
          const id = String(character.id);
          const bundle = character.freesr || {};
          if (!bundle.avatar) continue;
          this.db.relics = this.db.relics.filter(item => Number(item.equip_avatar) !== Number(id));
          this.db.lightcones = this.db.lightcones.filter(item => Number(item.equip_avatar) !== Number(id));
          this.db.avatars[id] = bundle.avatar;
          if (bundle.lightcone) this.db.lightcones.push(bundle.lightcone);
          for (const relic of bundle.relics || []) this.db.relics.push(relic);
          imported += 1;
        }
        if (!imported) {
          this.toast('选中的角色没有可导入的数据', 'error');
          return;
        }
        this.db = core.normalizeDb(this.catalog, this.db);
        this.ui.activeId = String(characters[0].id);
        this.ui.tab = 'overview';
        this.ui.modal = null;
        this.focusActiveRoster();
        this.toast(`已导入 ${imported} 名角色的 UID 配装`, 'success');
      },
      triggerImport() {
        if (this.$refs.fileInput) this.$refs.fileInput.click();
      },
      async onFileSelected(event) {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        try {
          const text = await file.text();
          let data;
          try {
            data = JSON.parse(text);
          } catch (error) {
            throw new Error('这个文件不是有效的 JSON。');
          }
          if (!data || typeof data !== 'object' || !data.avatars || typeof data.avatars !== 'object') {
            throw new Error('文件里没有 avatars 配置，不是 freesr-data.json。');
          }
          const count = Object.keys(data.avatars).length;
          if (
            !window.confirm(
              `导入「${file.name}」将替换编辑器里的当前配置（${count} 名角色）。\n\n不会立刻修改游戏；需要同步时再点「同步到游戏」。继续？`
            )
          )
            return;
          this.applyDatabase(data, file.name);
          this.toast(`已导入 ${file.name}`, 'success');
        } catch (error) {
          this.toast(error.message || String(error), 'error');
        }
      },
      exportJson() {
        try {
          const data = core.buildExportData(this.catalog, this.db);
          downloadJsonFile('freesr-data.json', data);
          this.toast('已导出 freesr-data.json', 'success');
        } catch (error) {
          this.toast(error.message || String(error), 'error');
        }
      },
      async loadPpsrSample() {
        if (!this.info.ppSR_sample_available) {
          this.toast('没有找到 ppSR 的 freesr-data.json。', 'error');
          return;
        }
        try {
          const result = await apiGet('/api/ppsr/sample');
          const count = Object.keys((result.data && result.data.avatars) || {}).length;
          if (
            !window.confirm(
              `载入 ppSR 示例配置（${count} 名角色的模板配装）？\n\n会替换编辑器当前配置，但不会立刻改游戏。继续？`
            )
          )
            return;
          this.applyDatabase(result.data, 'ppSR 示例配置');
          this.toast(`已载入 ppSR 示例配置（${count} 名角色）`, 'success');
        } catch (error) {
          this.toast(error.message || String(error), 'error');
        }
      },
    },
  });

  app.component('app-img', AppImg);
  app.mount('#app');
})();
