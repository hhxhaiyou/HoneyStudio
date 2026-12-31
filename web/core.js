(function (global) {
  'use strict';

  const CDN_ASSET_BASE = 'https://cdn.neonteam.dev/neonteam/assets/';
  const PLACEHOLDER =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">' +
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
        '<stop stop-color="#263248"/><stop offset="1" stop-color="#0d1320"/></linearGradient></defs>' +
        '<rect width="160" height="160" rx="24" fill="url(#g)"/>' +
        '<path d="M80 30l35 20v40l-35 20-35-20V50z" fill="none" stroke="#e6ca92" stroke-width="3" opacity=".55"/>' +
        '<path d="M80 52l20 12v22L80 98 60 86V64z" fill="#e6ca92" opacity=".22"/></svg>'
    );

  const SLOT_DEFS = [
    { type: 'HEAD', label: '头部', short: '头', group: 'outer' },
    { type: 'HAND', label: '手部', short: '手', group: 'outer' },
    { type: 'BODY', label: '躯干', short: '躯', group: 'outer' },
    { type: 'FOOT', label: '脚部', short: '脚', group: 'outer' },
    { type: 'NECK', label: '位面球', short: '球', group: 'inner' },
    { type: 'OBJECT', label: '连结绳', short: '绳', group: 'inner' },
  ];
  const SLOT_MAP = Object.fromEntries(SLOT_DEFS.map(slot => [slot.type, slot]));
  const SLOT_ORDER = SLOT_DEFS.map(slot => slot.type);
  const OUTER_SLOTS = ['HEAD', 'HAND', 'BODY', 'FOOT'];
  const INNER_SLOTS = ['NECK', 'OBJECT'];
  const RARITY_COLORS = { 5: '#f3c96b', 4: '#b895ff', 3: '#6db6f5', 2: '#78c6a3', 1: '#a6acb9' };
  const ELEMENT_COLORS = {
    Physical: '#d2d5df',
    Fire: '#ff8567',
    Ice: '#86d9ff',
    Thunder: '#c596ff',
    Wind: '#7ce4c4',
    Quantum: '#8e7bff',
    Imaginary: '#ffe27a',
  };
  const ANCHOR_FALLBACK = {
    Point01: '普攻',
    Point02: '战技',
    Point03: '终结技',
    Point04: '天赋',
    Point05: '秘技',
  };
  const PROMO_LABELS = ['未晋阶', '晋阶 1', '晋阶 2', '晋阶 3', '晋阶 4', '晋阶 5', '晋阶 6'];

  function clamp(value, min, max, fallback = min) {
    const number = Number(value);
    if (!Number.isFinite(number)) return fallback;
    return Math.min(max, Math.max(min, number));
  }

  function deepClone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function plainGameText(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/<[^>]*>/g, '')
      .replace(/\{NICKNAME\}/g, '开拓者')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  }

  function formatGameText(raw, params) {
    if (raw === null || raw === undefined) return '';
    let text = String(raw)
      .replace(/\{NICKNAME\}/g, '开拓者')
      .replace(/\\n/g, '\n');
    const values = Array.isArray(params) ? params : [];
    text = text.replace(/#(\d+)\[(i|f(\d*))\](%?)/g, (match, index, kind, decimals, percent) => {
      const value = Number(values[Number(index) - 1]);
      if (!Number.isFinite(value)) return match;
      const digits = kind[0] === 'f' ? Number(decimals || 0) : 0;
      const shown = percent ? value * 100 : value;
      return shown.toFixed(digits) + (percent ? '%' : '');
    });
    let html = escapeHtml(text);
    html = html
      .replace(/&lt;color=#([0-9a-fA-F]{3,8})&gt;/g, '<span style="color:#$1">')
      .replace(/&lt;\/color&gt;/g, '</span>')
      .replace(/&lt;\/?(?:u|unbreak)&gt;/g, '')
      .replace(/&lt;br\s*\/?&gt;/g, '<br>')
      .replace(/\r?\n/g, '<br>');
    return html;
  }

  function textOf(catalog, value) {
    if (value === null || value === undefined) return '';
    const hit = catalog.tm[String(value)];
    if (hit !== undefined) return String(hit);
    return typeof value === 'string' ? value : '';
  }

  function isPercentProperty(prop) {
    return /(?:Ratio|Base)$/.test(String(prop || ''));
  }

  function formatStatValue(prop, value) {
    const number = Number(value) || 0;
    if (prop === 'SpeedDelta' || prop === 'BaseSpeed') return number.toFixed(1);
    if (isPercentProperty(prop)) return (Math.floor(number * 1000) / 10).toFixed(1) + '%';
    return Math.floor(number).toLocaleString('en-US');
  }

  function statName(catalog, prop) {
    const item = catalog.statProperties[prop];
    return plainGameText(item && textOf(catalog, item.name)) || prop || '';
  }

  function isPercentDisplayProp(prop) {
    return (
      prop === 'CriticalChanceBase' ||
      prop === 'CriticalDamageBase' ||
      prop === 'BreakDamageAddedRatioBase' ||
      prop === 'StatusProbabilityBase' ||
      prop === 'StatusResistanceBase' ||
      prop === 'SPRatioBase'
    );
  }

  function mainStatFormat(prop, value) {
    const number = Number(value) || 0;
    if (prop === 'SpeedDelta') return number.toFixed(1);
    if (isPercentDisplayProp(prop)) return (Math.floor(number * 1000) / 10).toFixed(1) + '%';
    return Math.floor(number).toLocaleString('en-US');
  }

  function buildCatalog(raw) {
    const catalog = Object.assign({}, raw);
    catalog.tm = (raw.textmaps && (raw.textmaps.CN || raw.textmaps.EN)) || {};
    catalog.avatars = raw.avatars || {};
    catalog.relics = raw.relics || {};
    catalog.lightcones = raw.lightcones || {};
    catalog.paths = raw.paths || {};
    catalog.elements = raw.elements || {};
    catalog.exRanks = raw.exRanks || {};
    catalog.statProperties = raw.statProperties || raw.stat_properties || {};
    catalog.relicMainAffixes = raw.relicMainAffixes || {};
    catalog.relicSubAffixes = raw.relicSubAffixes || {};
    catalog.relicSets = raw.relicSets || {};
    catalog.statIcons = {};
    catalog.lightconeList = [];
    catalog.avatarList = [];
    catalog.relicSetList = [];
    catalog.outerSets = [];
    catalog.innerSets = [];
    catalog.relicChoicesBySlot = Object.fromEntries(SLOT_ORDER.map(type => [type, []]));
    catalog.bestRelicBySetSlot = {};

    for (const [prop, item] of Object.entries(catalog.statProperties)) {
      const iconName = item && item.icon_name;
      if (iconName) {
        const rel = String(iconName).replace(/\.png$/i, '.webp');
        catalog.statIcons[prop] = `/assets/spriteoutput/ui/avatar/icon/${rel}`;
      }
    }

    for (const [id, avatar] of Object.entries(catalog.avatars)) {
      const rawName = textOf(catalog, avatar.name);
      avatar.nameText = plainGameText(rawName) || avatar.tag || `角色 ${avatar.id}`;
      if (/\{NICKNAME\}/.test(rawName)) {
        avatar.nameText += ` · ${pathName(catalog, avatar.path)}`;
        if (String(avatar.tag || '').startsWith('playerboy')) avatar.nameText += '（男）';
        if (String(avatar.tag || '').startsWith('playergirl')) avatar.nameText += '（女）';
      }
      avatar.pathName = pathName(catalog, avatar.path);
      avatar.elementName = elementName(catalog, avatar.element);
      catalog.avatarList.push(avatar);
    }
    catalog.avatarList.sort((a, b) => b.rarity - a.rarity || a.nameText.localeCompare(b.nameText, 'zh-Hans-CN') || a.id - b.id);

    for (const [id, lc] of Object.entries(catalog.lightcones)) {
      lc.nameText = plainGameText(textOf(catalog, lc.name)) || `光锥 ${lc.id}`;
      lc.pathName = pathName(catalog, lc.path);
      lc.maxRank = (lc.rank && Array.isArray(lc.rank.properties) && lc.rank.properties.length) || 5;
      lc.maxPromotion = lc.promotion && Array.isArray(lc.promotion.values) ? Math.max(0, lc.promotion.values.length - 1) : 6;
      catalog.lightconeList.push(lc);
    }
    catalog.lightconeList.sort((a, b) => b.rarity - a.rarity || a.pathName.localeCompare(b.pathName, 'zh-Hans-CN') || a.nameText.localeCompare(b.nameText, 'zh-Hans-CN'));

    const relicGroups = new Map();
    for (const [id, piece] of Object.entries(catalog.relics)) {
      piece.nameText = plainGameText(textOf(catalog, piece.name)) || `遗器 ${piece.id}`;
      piece.slotLabel = (SLOT_MAP[piece.type] && SLOT_MAP[piece.type].label) || piece.type;
      const key = `${piece.set_id}:${piece.type}`;
      if (!relicGroups.has(key)) relicGroups.set(key, []);
      relicGroups.get(key).push(piece);
    }
    const setTypeMap = new Map();
    for (const [key, list] of relicGroups) {
      list.sort((a, b) => b.rarity - a.rarity || b.max_level - a.max_level || b.id - a.id);
      const best = list[0];
      const [setId, type] = key.split(':');
      catalog.bestRelicBySetSlot[`${setId}:${type}`] = best;
      catalog.relicChoicesBySlot[type].push(best);
      if (!setTypeMap.has(setId)) setTypeMap.set(setId, new Set());
      setTypeMap.get(setId).add(type);
    }
    for (const type of SLOT_ORDER) {
      catalog.relicChoicesBySlot[type].sort(
        (a, b) =>
          String(setName(catalog, a.set_id)).localeCompare(String(setName(catalog, b.set_id)), 'zh-Hans-CN') ||
          b.rarity - a.rarity ||
          b.id - a.id
      );
    }
    for (const [id, set] of Object.entries(catalog.relicSets)) {
      set.nameText = plainGameText(textOf(catalog, set.name)) || `遗器套装 ${set.id}`;
      set.types = setTypeMap.get(String(id)) || new Set();
      catalog.relicSetList.push(set);
      if (OUTER_SLOTS.every(type => set.types.has(type))) catalog.outerSets.push(set);
      if (INNER_SLOTS.every(type => set.types.has(type))) catalog.innerSets.push(set);
    }
    // A few very new sets have no individual piece names in the textmap yet.
    // Keep them usable with a readable set + slot fallback rather than an id.
    for (const piece of Object.values(catalog.relics)) {
      if (/^遗器 \d+$/.test(piece.nameText)) {
        piece.nameText = `${setName(catalog, piece.set_id)} · ${piece.slotLabel}`;
      }
    }
    catalog.relicSetList.sort((a, b) => b.id - a.id);
    catalog.outerSets.sort((a, b) => b.id - a.id);
    catalog.innerSets.sort((a, b) => b.id - a.id);

    catalog.elementList = [['全部', '全部属性']].concat(
      Object.entries(catalog.elements)
        .map(([id, item]) => [id, textOf(catalog, item.name) || id])
        .sort((a, b) => a[1].localeCompare(b[1], 'zh-Hans-CN'))
    );
    const pathEntries = new Map(
      Object.values(catalog.paths).map(item => [
        item.id,
        plainGameText(textOf(catalog, item.text) || item.name) || item.id,
      ])
    );
    for (const avatar of catalog.avatarList) {
      if (avatar.path && !pathEntries.has(avatar.path)) {
        pathEntries.set(avatar.path, avatar.pathName || avatar.path);
      }
    }
    catalog.pathList = [['全部', '全部命途']].concat(
      [...pathEntries.entries()].sort((a, b) => a[1].localeCompare(b[1], 'zh-Hans-CN'))
    );
    catalog.byId = id => catalog.avatars[String(id)] || null;
    return catalog;
  }

  function pathName(catalog, id) {
    if (id === 'Unknown') return '终末';
    const item = catalog.paths && catalog.paths[id];
    return plainGameText(item && (textOf(catalog, item.text) || item.name)) || id || '';
  }

  function elementName(catalog, id) {
    const item = catalog.elements && catalog.elements[id];
    return plainGameText(item && textOf(catalog, item.name)) || id || '';
  }

  function setName(catalog, id) {
    const item = catalog.relicSets && catalog.relicSets[String(id)];
    return (item && item.nameText) || `套装 ${id}`;
  }

  function getTree(meta, enhanced) {
    if (!meta) return {};
    if (enhanced && meta.skill_trees_enhanced && Object.keys(meta.skill_trees_enhanced).length) {
      return meta.skill_trees_enhanced;
    }
    return meta.skill_trees || {};
  }

  function getSkillsMeta(meta, enhanced) {
    if (!meta) return {};
    if (enhanced && meta.skills_enhanced && Object.keys(meta.skills_enhanced).length) {
      return meta.skills_enhanced;
    }
    return meta.skills || {};
  }

  function getRanks(meta, enhanced) {
    if (!meta) return [];
    const source =
      enhanced && meta.ranks_enhanced && Object.keys(meta.ranks_enhanced).length
        ? meta.ranks_enhanced
        : meta.ranks || {};
    return Object.values(source).sort((a, b) => a.rank - b.rank);
  }

  function isEnhancedEntry(entry, meta) {
    if (!entry) return false;
    if (meta) {
      const skills = (entry.data && entry.data.skills) || {};
      const keys = Object.keys(skills);
      const enhancedTree = meta.skill_trees_enhanced || {};
      const baseTree = meta.skill_trees || {};
      if (keys.length && Object.keys(enhancedTree).length) {
        const hasEnhanced = keys.some(key => Object.prototype.hasOwnProperty.call(enhancedTree, key));
        const hasBase = keys.some(key => Object.prototype.hasOwnProperty.call(baseTree, key));
        if (hasEnhanced && !hasBase) return true;
        if (hasBase && !hasEnhanced) return false;
      }
    }
    return Boolean(entry.enhanced_id);
  }

  function maxPromotionOf(meta) {
    if (!meta || !meta.promotions) return 6;
    return Math.max(0, ...Object.keys(meta.promotions).map(Number).filter(Number.isFinite));
  }

  function defaultSkillsFor(meta, enhanced) {
    const skills = {};
    for (const node of Object.values(getTree(meta, enhanced))) {
      skills[node.id] = node.max_level > 1 ? node.max_level : 1;
    }
    return skills;
  }

  function makeNewAvatar(catalog, avatarId) {
    const meta = catalog.avatars[String(avatarId)];
    if (!meta) return null;
    return {
      owner_uid: 0,
      avatar_id: Number(avatarId),
      data: { rank: 0, skills: defaultSkillsFor(meta, false) },
      level: 80,
      promotion: maxPromotionOf(meta),
      techniques: (meta.technique_buff || []).map(item => item.id),
      sp_value: 0,
      sp_max: Math.round(Number(meta.max_sp) || 0),
    };
  }

  function normalizeDb(catalog, raw) {
    const db = deepClone(raw && typeof raw === 'object' ? raw : {});
    if (!db.avatars || typeof db.avatars !== 'object' || Array.isArray(db.avatars)) db.avatars = {};
    if (!Array.isArray(db.relics)) db.relics = [];
    if (!Array.isArray(db.lightcones)) db.lightcones = [];
    if (!('battle_config' in db) && 'battleConfig' in db) {
      db.battle_config = db.battleConfig;
      delete db.battleConfig;
    }

    const cleanAvatars = {};
    for (const [key, entry] of Object.entries(db.avatars)) {
      if (!entry || typeof entry !== 'object') continue;
      const meta = catalog.avatars[String(entry.avatar_id ?? key)] || catalog.avatars[String(key)];
      const avatarId = Number(entry.avatar_id ?? key);
      if (!Number.isFinite(avatarId)) continue;
      entry.avatar_id = avatarId;
      entry.level = clamp(entry.level, 1, 80, 80);
      entry.promotion = clamp(entry.promotion, 0, maxPromotionOf(meta), 0);
      if (!entry.data || typeof entry.data !== 'object') entry.data = {};
      entry.data.rank = clamp(entry.data.rank, 0, 6, 0);
      if (!entry.data.skills || typeof entry.data.skills !== 'object') entry.data.skills = {};
      const skills = {};
      for (const [id, level] of Object.entries(entry.data.skills)) {
        const number = Number(level);
        if (Number.isFinite(number) && number > 0) skills[String(id)] = number;
      }
      entry.data.skills = skills;
      if (Array.isArray(entry.data.ex_rank_id_list)) {
        const allowedEx = new Set(exRankListFor(catalog, avatarId).map(item => Number(item.id)));
        if (allowedEx.size) {
          const exIds = [...new Set(entry.data.ex_rank_id_list.map(Number).filter(id => allowedEx.has(id)))];
          if (exIds.length) entry.data.ex_rank_id_list = exIds;
          else delete entry.data.ex_rank_id_list;
        }
      }
      cleanAvatars[String(avatarId)] = entry;
    }
    db.avatars = cleanAvatars;

    for (const relic of db.relics) {
      if (!relic || typeof relic !== 'object') continue;
      const meta = catalog.relics[String(relic.relic_id)];
      relic.relic_id = Number(relic.relic_id);
      relic.equip_avatar = Number(relic.equip_avatar) || 0;
      relic.level = clamp(relic.level, 0, meta ? meta.max_level : 15, 0);
      relic.main_affix_id = Number(relic.main_affix_id) || 0;
      relic.relic_set_id = meta ? Number(meta.set_id) : Number(relic.relic_set_id) || 0;
      relic.internal_uid = Number.isFinite(Number(relic.internal_uid)) ? Number(relic.internal_uid) : 0;
      if (!Array.isArray(relic.sub_affixes)) relic.sub_affixes = [];
      relic.sub_affixes = relic.sub_affixes
        .filter(sub => sub && Number.isFinite(Number(sub.sub_affix_id)))
        .map(sub => ({
          sub_affix_id: Number(sub.sub_affix_id),
          count: clamp(sub.count, 1, 6, 1),
          step: clamp(sub.step, 0, 5, 0),
        }));
      // Remove duplicate sub-affix ids; the game only accepts one entry per property.
      const seen = new Set();
      relic.sub_affixes = relic.sub_affixes.filter(sub => {
        if (seen.has(sub.sub_affix_id)) return false;
        seen.add(sub.sub_affix_id);
        return true;
      });
    }
    for (const lc of db.lightcones) {
      if (!lc || typeof lc !== 'object') continue;
      const meta = catalog.lightcones[String(lc.item_id)];
      lc.item_id = Number(lc.item_id);
      lc.equip_avatar = Number(lc.equip_avatar) || 0;
      lc.level = clamp(lc.level, 1, 80, 80);
      lc.rank = clamp(lc.rank, 1, meta ? meta.maxRank : 5, 1);
      lc.promotion = clamp(lc.promotion, 0, meta ? meta.maxPromotion : 6, 0);
      lc.internal_uid = Number.isFinite(Number(lc.internal_uid)) ? Number(lc.internal_uid) : 0;
    }
    return db;
  }

  function nextUid(db) {
    let max = 0;
    for (const item of db.relics) max = Math.max(max, Number(item.internal_uid) || 0);
    for (const item of db.lightcones) max = Math.max(max, Number(item.internal_uid) || 0);
    return max + 1;
  }

  function relicSlotType(catalog, relic) {
    const meta = catalog.relics[String(relic && relic.relic_id)];
    return meta ? meta.type : '';
  }

  function activeAvatarRelics(catalog, db, avatarId) {
    const wanted = Number(avatarId);
    return db.relics
      .filter(relic => Number(relic.equip_avatar) === wanted)
      .sort((a, b) => SLOT_ORDER.indexOf(relicSlotType(catalog, a)) - SLOT_ORDER.indexOf(relicSlotType(catalog, b)));
  }

  function relicEntryForSlot(catalog, db, avatarId, slotType) {
    const wanted = Number(avatarId);
    return db.relics.find(relic => Number(relic.equip_avatar) === wanted && relicSlotType(catalog, relic) === slotType) || null;
  }

  function lightconeEntryForAvatar(db, avatarId) {
    const wanted = Number(avatarId);
    return db.lightcones.find(lc => Number(lc.equip_avatar) === wanted) || null;
  }

  function mainAffixMeta(catalog, piece) {
    if (!piece) return null;
    const group = catalog.relicMainAffixes[String(piece.main_affix_id)];
    return group && group.affixes ? group.affixes : {};
  }

  function subAffixMeta(catalog, piece) {
    if (!piece) return {};
    const group =
      catalog.relicSubAffixes[String(piece.sub_affix_id)] ||
      catalog.relicSubAffixes[String(piece.rarity)] ||
      {};
    return group.affixes || {};
  }

  function defaultMainAffix(catalog, piece, avatarMeta, slotType) {
    const options = Object.values(mainAffixMeta(catalog, piece) || {});
    if (!options.length) return 0;
    let preferred = [];
    if (slotType === 'BODY') preferred = ['CriticalChanceBase', 'CriticalDamageBase', 'HPAddedRatio', 'AttackAddedRatio', 'DefenceAddedRatio'];
    else if (slotType === 'FOOT') preferred = ['SpeedDelta', 'AttackAddedRatio', 'HPAddedRatio', 'DefenceAddedRatio'];
    else if (slotType === 'NECK') {
      const elementProp = avatarMeta ? `${avatarMeta.element}AddedRatio` : '';
      preferred = [elementProp, 'AttackAddedRatio', 'HPAddedRatio', 'DefenceAddedRatio', 'PhysicalAddedRatio'];
    } else if (slotType === 'OBJECT') {
      const supportPaths = new Set(['Shaman', 'Priest', 'Knight', 'Memory']);
      preferred = avatarMeta && supportPaths.has(avatarMeta.path)
        ? ['SPRatioBase', 'HPAddedRatio', 'DefenceAddedRatio', 'AttackAddedRatio']
        : ['AttackAddedRatio', 'HPAddedRatio', 'DefenceAddedRatio', 'BreakDamageAddedRatioBase', 'SPRatioBase'];
    }
    for (const prop of preferred) {
      const hit = options.find(item => item.property === prop);
      if (hit) return hit.affix_id;
    }
    return options[0].affix_id;
  }

  function subAffixValue(catalog, piece, sub) {
    const meta = subAffixMeta(catalog, piece)[String(sub.sub_affix_id)];
    if (!meta) return 0;
    return (Number(sub.count) || 0) * (Number(meta.base) || 0) + (Number(sub.step) || 0) * (Number(meta.step) || 0);
  }

  function makeRelicForSlot(catalog, avatarId, slotType, setId, level, existing, keepExisting) {
    const meta = catalog.avatars[String(avatarId)];
    const piece = catalog.bestRelicBySetSlot[`${setId}:${slotType}`];
    if (!piece) return null;
    const mainOptions = mainAffixMeta(catalog, piece) || {};
    let mainAffix = existing && keepExisting ? Number(existing.main_affix_id) : 0;
    if (!mainOptions[String(mainAffix)]) mainAffix = defaultMainAffix(catalog, piece, meta, slotType);
    let subs = [];
    if (existing && keepExisting) {
      const subOptions = subAffixMeta(catalog, piece);
      const seen = new Set();
      subs = (existing.sub_affixes || [])
        .filter(sub => subOptions[String(sub.sub_affix_id)] && !seen.has(Number(sub.sub_affix_id)) && seen.add(Number(sub.sub_affix_id)))
        .slice(0, 4)
        .map(sub => ({
          sub_affix_id: Number(sub.sub_affix_id),
          count: clamp(sub.count, 1, 6, 1),
          step: clamp(sub.step, 0, 5, 0),
        }));
    }
    return {
      internal_uid: existing ? Number(existing.internal_uid) || 0 : 0,
      equip_avatar: Number(avatarId),
      level: clamp(level, 0, piece.max_level, piece.max_level),
      main_affix_id: mainAffix,
      relic_id: piece.id,
      relic_set_id: piece.set_id,
      sub_affixes: subs,
    };
  }

  function activeSetBonuses(catalog, relics) {
    const counts = new Map();
    for (const relic of relics || []) {
      const piece = catalog.relics[String(relic.relic_id)];
      if (!piece) continue;
      const key = String(piece.set_id);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const result = [];
    for (const [setId, count] of counts) {
      if (count < 2) continue;
      const set = catalog.relicSets[setId];
      if (!set) continue;
      const bonuses = [];
      if (set.set_bonus && set.set_bonus['2']) bonuses.push({ pieces: 2, data: set.set_bonus['2'] });
      if (count >= 4 && set.set_bonus && set.set_bonus['4']) bonuses.push({ pieces: 4, data: set.set_bonus['4'] });
      result.push({ setId: Number(setId), set, count, bonuses });
    }
    result.sort((a, b) => b.count - a.count || b.setId - a.setId);
    return result;
  }

  function calcStatsFor(catalog, entry, relics, lightcones) {
    const empty = {
      HPDelta: 0, AttackDelta: 0, DefenceDelta: 0, SpeedDelta: 0,
      CriticalChanceBase: 0, CriticalDamageBase: 0, BreakDamageAddedRatioBase: 0,
      StatusResistanceBase: 0, SPRatioBase: 0, StatusProbabilityBase: 0, HealRatioBase: 0,
      props: {},
    };
    if (!entry) return empty;
    const meta = catalog.avatars[String(entry.avatar_id)];
    if (!meta) return empty;
    const enhanced = isEnhancedEntry(entry, meta);
    const promo = meta.promotions && (meta.promotions[String(entry.promotion)] || meta.promotions['0']);
    if (!promo) return empty;
    const level = clamp(entry.level, 1, 80, 80);
    const base = (stat, label) => {
      const item = stat[label] || {};
      return (Number(item.base) || 0) + (Number(item.step) || 0) * (level - 1);
    };
    let hp = base(promo, 'hp');
    let atk = base(promo, 'atk');
    let def = base(promo, 'def');
    let spd = base(promo, 'spd');
    let critRate = base(promo, 'crit_rate');
    let critDamage = base(promo, 'crit_dmg');

    const props = {};
    const add = (prop, value) => {
      if (!prop) return;
      props[prop] = (props[prop] || 0) + (Number(value) || 0);
    };

    for (const relic of relics || []) {
      const piece = catalog.relics[String(relic.relic_id)];
      if (!piece) continue;
      const main = (mainAffixMeta(catalog, piece) || {})[String(relic.main_affix_id)];
      if (main) add(main.property, (Number(main.base) || 0) + (Number(main.step) || 0) * (Number(relic.level) || 0));
      for (const sub of relic.sub_affixes || []) {
        const subMeta = subAffixMeta(catalog, piece)[String(sub.sub_affix_id)];
        if (subMeta) add(subMeta.property, subAffixValue(catalog, piece, sub));
      }
    }
    for (const item of activeSetBonuses(catalog, relics)) {
      for (const bonus of item.bonuses) {
        for (const prop of bonus.data.properties || []) add(prop.type, prop.value);
      }
    }

    const lc = (lightcones || []).find(item => Number(item.equip_avatar) === Number(entry.avatar_id));
    const lcMeta = lc ? catalog.lightcones[String(lc.item_id)] : null;
    if (lc && lcMeta) {
      const values = (lcMeta.promotion && lcMeta.promotion.values) || [];
      const lcPromo = values[clamp(lc.promotion, 0, Math.max(0, values.length - 1), 0)];
      if (lcPromo) {
        atk += base(lcPromo, 'atk');
        def += base(lcPromo, 'def');
        hp += base(lcPromo, 'hp');
      }
      if (lcMeta.path === meta.path && lcMeta.rank && Array.isArray(lcMeta.rank.properties)) {
        const rankProps = lcMeta.rank.properties[clamp(lc.rank, 1, lcMeta.maxRank || 5, 1) - 1] || [];
        for (const prop of rankProps) add(prop.type, prop.value);
      }
    }

    const tree = getTree(meta, enhanced);
    const skills = entry.data && entry.data.skills ? entry.data.skills : {};
    for (const node of Object.values(tree)) {
      if (Number(skills[String(node.id)]) !== 1) continue;
      for (const addon of node.status_add_list || []) add(addon.type, addon.value);
    }

    let hpFlat = 0, atkFlat = 0, defFlat = 0, spdFlat = 0;
    let breakEffect = 0, effectRes = 0, energyRegen = 0, effectHit = 0, healBonus = 0;
    const damageBonus = {};
    for (const [prop, value] of Object.entries(props)) {
      switch (prop) {
        case 'AttackAddedRatio': atk *= 1 + value; break;
        case 'DefenceAddedRatio': def *= 1 + value; break;
        case 'HPAddedRatio': hp *= 1 + value; break;
        case 'SpeedAddedRatio': spd *= 1 + value; break;
        case 'CriticalChanceBase': critRate += value; break;
        case 'CriticalDamageBase': critDamage += value; break;
        case 'BreakDamageAddedRatioBase': breakEffect += value; break;
        case 'StatusResistanceBase': effectRes += value; break;
        case 'SPRatioBase': energyRegen += value; break;
        case 'StatusProbabilityBase': effectHit += value; break;
        case 'HealRatioBase': healBonus += value; break;
        case 'HPDelta': hpFlat += value; break;
        case 'AttackDelta': atkFlat += value; break;
        case 'DefenceDelta': defFlat += value; break;
        case 'BaseSpeed':
        case 'SpeedDelta': spdFlat += value; break;
        default:
          if (prop.toLowerCase().includes('addedratio')) damageBonus[prop] = (damageBonus[prop] || 0) + value;
      }
    }
    if (damageBonus.AllDamageTypeAddedRatio) {
      for (const key of Object.keys(damageBonus)) {
        if (!key.toLowerCase().includes('alldamagetype')) damageBonus[key] += damageBonus.AllDamageTypeAddedRatio;
      }
      delete damageBonus.AllDamageTypeAddedRatio;
    }
    return {
      HPDelta: hp + hpFlat,
      AttackDelta: atk + atkFlat,
      DefenceDelta: def + defFlat,
      SpeedDelta: spd + spdFlat,
      CriticalChanceBase: critRate,
      CriticalDamageBase: critDamage,
      BreakDamageAddedRatioBase: breakEffect,
      StatusResistanceBase: effectRes,
      SPRatioBase: energyRegen,
      StatusProbabilityBase: effectHit,
      HealRatioBase: healBonus,
      damageBonus,
      props,
    };
  }

  function traceGroups(catalog, entry) {
    if (!entry) return [];
    const meta = catalog.avatars[String(entry.avatar_id)];
    if (!meta) return [];
    const enhanced = isEnhancedEntry(entry, meta);
    const tree = getTree(meta, enhanced);
    const skillsMeta = getSkillsMeta(meta, enhanced);
    const savedSkills = entry.data && entry.data.skills ? entry.data.skills : {};
    const groups = new Map();
    const extras = [];

    for (const node of Object.values(tree)) {
      const currentLevel = clamp(savedSkills[String(node.id)] ?? 0, 0, node.max_level || 1, 0);
      const linkedSkillIds = node.level_up_skills || [];
      let label = '';
      let linkedSkill = null;
      for (const skillId of linkedSkillIds) {
        const skill = skillsMeta[String(skillId)];
        if (!skill) continue;
        const maybe = textOf(catalog, skill.type_text);
        if (maybe) label = maybe;
        if (!linkedSkill) linkedSkill = skill;
      }
      if (!label && ANCHOR_FALLBACK[node.anchor]) label = ANCHOR_FALLBACK[node.anchor];
      const rawParams = linkedSkill
        ? (linkedSkill.params && linkedSkill.params[Math.min(currentLevel, linkedSkill.params.length) - 1]) || []
        : (node.params && ((Array.isArray(node.params[0]) && node.params[0]) || node.params[0])) || [];
      const params = Array.isArray(rawParams) ? rawParams : [];
      const descriptionRef = linkedSkill && linkedSkill.desc ? linkedSkill.desc : node.desc;
      const item = {
        id: node.id,
        node,
        nameHtml: formatGameText(textOf(catalog, node.name), params),
        descHtml: formatGameText(textOf(catalog, descriptionRef), params),
        level: currentLevel,
        maxLevel: node.max_level || 1,
        icon: node.icon || (linkedSkill && linkedSkill.icon) || '',
        anchor: node.anchor || 'None',
      };
      if (label) {
        if (!groups.has(label)) groups.set(label, { label, nodes: [] });
        groups.get(label).nodes.push(item);
      } else {
        extras.push(item);
      }
    }
    const order = ['普攻', '战技', '终结技', '天赋', '秘技', '欢愉技', '终末技', '助战技', '星神权能'];
    const list = [...groups.values()].sort((a, b) => {
      const ai = order.indexOf(a.label);
      const bi = order.indexOf(b.label);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.label.localeCompare(b.label, 'zh-Hans-CN');
    });
    if (extras.length) list.push({ label: '额外能力与属性', nodes: extras, extra: true });
    return list;
  }

  function eidolonsFor(catalog, entry) {
    if (!entry) return [];
    const meta = catalog.avatars[String(entry.avatar_id)];
    if (!meta) return [];
    const enhanced = isEnhancedEntry(entry, meta);
    return getRanks(meta, enhanced).map(rank => ({
      ...rank,
      nameHtml: formatGameText(textOf(catalog, rank.name), rank.params || []),
      descHtml: formatGameText(textOf(catalog, rank.desc), rank.params || []),
      unlocked: Number(entry.data && entry.data.rank) >= rank.rank,
    }));
  }

  function exRankListFor(catalog, avatarId) {
    const table = (catalog && catalog.exRanks) || {};
    const list = table[String(avatarId)];
    return Array.isArray(list) ? list : [];
  }

  function exRankIdsFor(catalog, entry) {
    const allowed = new Set(exRankListFor(catalog, entry && entry.avatar_id).map(item => Number(item.id)));
    const raw = entry && entry.data && Array.isArray(entry.data.ex_rank_id_list) ? entry.data.ex_rank_id_list : [];
    return [...new Set(raw.map(Number).filter(id => allowed.has(id)))];
  }

  /**
   * 奇缘星魂（参考站的 EX 星魂）：独立于 1-6 魂，启用时写入
   * data.ex_rank_id_list，随 freesr-data.json 一起同步到游戏。
   */
  function exRanksFor(catalog, entry) {
    if (!entry) return [];
    const enabled = new Set(exRankIdsFor(catalog, entry));
    return exRankListFor(catalog, entry.avatar_id).map(rank => ({
      ...rank,
      nameHtml: formatGameText(textOf(catalog, rank.name), rank.params || []),
      descHtml: formatGameText(textOf(catalog, rank.desc), rank.params || []),
      enabled: enabled.has(Number(rank.id)),
    }));
  }

  function buildExportData(catalog, db) {
    const out = deepClone(db);
    delete out.battleConfig;
    if (!out.avatars || typeof out.avatars !== 'object') out.avatars = {};
    if (!Array.isArray(out.relics)) out.relics = [];
    if (!Array.isArray(out.lightcones)) out.lightcones = [];
    if (out.battle_config === null) delete out.battle_config;

    const avatars = {};
    for (const [key, entry] of Object.entries(out.avatars)) {
      const meta = catalog.avatars[String(entry.avatar_id ?? key)];
      const id = Number(entry.avatar_id ?? key);
      if (!Number.isFinite(id)) continue;
      entry.avatar_id = id;
      entry.level = clamp(entry.level, 1, 80, 80);
      entry.promotion = clamp(entry.promotion, 0, meta ? maxPromotionOf(meta) : 6, 0);
      if (!entry.data || typeof entry.data !== 'object') entry.data = {};
      entry.data.rank = clamp(entry.data.rank, 0, 6, 0);
      const tree = meta ? getTree(meta, isEnhancedEntry(entry, meta)) : null;
      const knownNodes = tree ? new Map(Object.values(tree).map(node => [String(node.id), node])) : null;
      const nextSkills = {};
      for (const [sid, rawLevel] of Object.entries(entry.data.skills || {})) {
        const node = knownNodes ? knownNodes.get(String(sid)) : null;
        if (knownNodes && !node) continue;
        const level = clamp(rawLevel, 1, node ? node.max_level : 80, 1);
        if (level > 0) nextSkills[String(sid)] = level;
      }
      entry.data.skills = nextSkills;
      if (exRankListFor(catalog, id).length) {
        const allowedEx = new Set(exRankListFor(catalog, id).map(item => Number(item.id)));
        const rawEx = Array.isArray(entry.data.ex_rank_id_list) ? entry.data.ex_rank_id_list : [];
        entry.data.ex_rank_id_list = [...new Set(rawEx.map(Number).filter(v => allowedEx.has(v)))];
      }
      if (entry.enhanced_id === null || entry.enhanced_id === undefined || entry.enhanced_id === 0) {
        delete entry.enhanced_id;
      }
      avatars[String(id)] = entry;
    }
    out.avatars = avatars;

    let uid = 0;
    for (const relic of out.relics) {
      const piece = catalog.relics[String(relic.relic_id)];
      const equip = Number(relic.equip_avatar) || 0;
      relic.equip_avatar = equip;
      relic.relic_id = Number(relic.relic_id);
      relic.relic_set_id = piece ? Number(piece.set_id) : Number(relic.relic_set_id) || 0;
      relic.level = clamp(relic.level, 0, piece ? piece.max_level : 15, 0);
      const mains = piece ? mainAffixMeta(catalog, piece) : null;
      if (mains && !mains[String(relic.main_affix_id)] && Object.keys(mains).length) {
        relic.main_affix_id = defaultMainAffix(catalog, piece, catalog.avatars[String(equip)], piece.type);
      }
      const subOptions = piece ? subAffixMeta(catalog, piece) : null;
      const seen = new Set();
      const subs = [];
      for (const sub of relic.sub_affixes || []) {
        const sid = Number(sub.sub_affix_id);
        if (!Number.isFinite(sid) || seen.has(sid)) continue;
        if (subOptions && Object.keys(subOptions).length && !subOptions[String(sid)]) continue;
        seen.add(sid);
        subs.push({
          sub_affix_id: sid,
          count: clamp(sub.count, 1, 6, 1),
          step: clamp(sub.step, 0, 5, 0),
        });
      }
      relic.sub_affixes = subs;
      relic.internal_uid = Number.isFinite(Number(relic.internal_uid)) && Number(relic.internal_uid) > 0
        ? Number(relic.internal_uid)
        : ++uid;
      uid = Math.max(uid, Number(relic.internal_uid) || 0);
    }
    for (const lc of out.lightcones) {
      const meta = catalog.lightcones[String(lc.item_id)];
      lc.item_id = Number(lc.item_id);
      lc.equip_avatar = Number(lc.equip_avatar) || 0;
      lc.level = clamp(lc.level, 1, 80, 80);
      lc.rank = clamp(lc.rank, 1, meta ? meta.maxRank : 5, 1);
      lc.promotion = clamp(lc.promotion, 0, meta ? meta.maxPromotion : 6, 0);
      lc.internal_uid = Number.isFinite(Number(lc.internal_uid)) ? Number(lc.internal_uid) : 0;
    }
    return out;
  }

  const api = {
    CDN_ASSET_BASE,
    PLACEHOLDER,
    SLOT_DEFS,
    SLOT_MAP,
    SLOT_ORDER,
    OUTER_SLOTS,
    INNER_SLOTS,
    RARITY_COLORS,
    ELEMENT_COLORS,
    PROMO_LABELS,
    clamp,
    deepClone,
    escapeHtml,
    plainGameText,
    formatGameText,
    textOf,
    isPercentProperty,
    isPercentDisplayProp,
    formatStatValue,
    statName,
    mainStatFormat,
    buildCatalog,
    pathName,
    elementName,
    setName,
    getTree,
    getSkillsMeta,
    getRanks,
    isEnhancedEntry,
    maxPromotionOf,
    defaultSkillsFor,
    makeNewAvatar,
    normalizeDb,
    nextUid,
    relicSlotType,
    activeAvatarRelics,
    relicEntryForSlot,
    lightconeEntryForAvatar,
    mainAffixMeta,
    subAffixMeta,
    defaultMainAffix,
    subAffixValue,
    makeRelicForSlot,
    activeSetBonuses,
    calcStatsFor,
    traceGroups,
    eidolonsFor,
    exRankListFor,
    exRankIdsFor,
    exRanksFor,
    buildExportData,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.HoneyCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
