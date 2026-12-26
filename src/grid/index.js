function normalizeGridLabel(value) {
  return String(value || '')
    .replace(/\u3000/g, ' ')
    .replace(/[\uff01-\uff5e]/g, (character) => String.fromCharCode(character.charCodeAt(0) - 0xfee0));
}

function repositionGridTooltip(tooltip, tile) {
  const tileRect = tile.getBoundingClientRect();
  const tooltipRect = tooltip.getBoundingClientRect();
  let left = tileRect.left + tileRect.width / 2 - tooltipRect.width / 2 + window.scrollX;
  let top = tileRect.top - tooltipRect.height - 10 + window.scrollY;
  if (top < window.scrollY) top = tileRect.bottom + 10 + window.scrollY;
  left = Math.max(window.scrollX + 8, Math.min(left, window.scrollX + window.innerWidth - tooltipRect.width - 8));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function visibleGridTooltip() {
  return [...document.querySelectorAll('body > .tooltip')]
    .reverse()
    .find((candidate) => getComputedStyle(candidate).display !== 'none');
}

function appendPowerMultiplier(tooltip, multiplier) {
  if (!tooltip || !multiplier || tooltip.querySelector('.be-power-multiplier')) return;
  if (tooltipIncludesPercentage(tooltip, multiplier.value)) return;
  const template = multiplier.kind === 'cap' ? text().multiplierCap : text().multiplier;
  if (!template) return;
  const line = document.createElement('span');
  line.className = 'be-power-multiplier';
  line.textContent = template.replace('{value}', String(multiplier.value));
  const effect = tooltip.children[1];
  if (effect) effect.append(line);
  else tooltip.append(line);
}

function grantsNextSuperEffectiveBoost(moveInfo, tile) {
  if (!moveInfo?.passiveId) return false;
  const japanese = passiveSkillDetails(moveInfo.passiveId, 'ja');
  const english = passiveSkillDetails(moveInfo.passiveId, 'en');
  const name = normalizeGridLabel(japanese?.name || english?.name || tile?.dataset?.tileName)
    .normalize('NFKC');
  return /次回抜群威力(?:上昇|↑)/.test(name)
    || /次回抜群威力(?:上昇状態|↑状態)にする/.test(normalizeGridLabel(japanese?.description).normalize('NFKC'))
    || /applies? (?:the )?supereffective\s*(?:↑|up)?\s*next effect/i.test(english?.description || '');
}

function powerBoostMoveScope(moveInfo, tile) {
  if (!moveInfo?.passiveId) return [];
  if (grantsNextSuperEffectiveBoost(moveInfo, tile)) return ['pokemon', 'sync', 'max'];
  const japanese = passiveSkillDetails(moveInfo.passiveId, 'ja');
  const english = passiveSkillDetails(moveInfo.passiveId, 'en');
  const name = normalizeGridLabel(japanese?.name || english?.name || tile?.dataset?.tileName)
    .normalize('NFKC');
  const description = normalizeGridLabel(japanese?.description || '').normalize('NFKC');
  const englishDescription = String(english?.description || '');
  const criticalStrike = /急所時(?:技)?威力(?:上昇|↑)/.test(name)
    || /^Critical Strike(?:\s|\d|$)/i.test(name);
  if (criticalStrike) return ['pokemon', 'sync', 'max'];

  // The effect text identifies the move class more reliably than a title:
  // a title can mention a sync move only as the condition (e.g. "after a sync move").
  const japaneseClauses = description.split(/[。.!?]/)
    .filter((clause) => /威力.{0,20}(?:あげる|上げる|あがる|上がる|アップ|上昇)/.test(clause))
    .map((clause) => clause.split(/(?:とき|あと|後)(?:は|に|だけ)?/).at(-1));
  const englishClauses = englishDescription.split(/[.!?]/)
    .filter((clause) => /(?:powers? up|boosts?|raises?|increases?)[^.]*(?:power|damage|moves?)/i.test(clause))
    .map((clause) => clause.match(/(?:powers? up|boosts?|raises?|increases?)(.*)/i)?.[1] || '');
  const clauses = japaneseClauses.length ? japaneseClauses : englishClauses;
  if (clauses.length) {
    const scope = new Set();
    clauses.forEach((source) => {
      if (/バディーズわざ|B技|sync moves?/i.test(source)) scope.add('sync');
      if (/バディーズダイマックスわざ|BD技|ダイマックスわざ|max moves?/i.test(source)) scope.add('max');
      const regularMoveText = source
        .replace(/バディーズダイマックスわざ|ダイマックスわざ|バディーズわざ|BD技|B技|(?:sync|max) moves?/gi, '');
      if (/ポケモンのわざ|P技|(?:技|わざ)(?:の)?威力|(?:pokemon|pokémon|buddy) moves?|\bmoves?\b/i
        .test(regularMoveText)) scope.add('pokemon');
    });
    if (scope.size) return ['pokemon', 'sync', 'max'].filter((kind) => scope.has(kind));
  }

  // The Grid title is available even while localized passive text is loading.
  if (!/(?:威力(?:上昇|↑|アップ)|(?:Power|Strike))/i.test(name)) return [];
  if (/(?:P技|ポケモン技).*(?:B技|バディーズ技)/i.test(name)) {
    return /(?:BD技|ダイマックス技)/i.test(name)
      ? ['pokemon', 'sync', 'max']
      : ['pokemon', 'sync'];
  }
  if (/(?:B技|バディーズ技).*(?:BD技|ダイマックス技)/i.test(name)) return ['sync', 'max'];
  if (/(?:BD技|ダイマックス技)/i.test(name)) return ['max'];
  if (/(?:B技|バディーズ技|Sync Move)/i.test(name) && !/(?:後|後に|After)/i.test(name)) return ['sync'];
  if (/(?:威力(?:上昇|↑|アップ)|Power)/i.test(name)) return ['pokemon'];
  return [];
}

function appendPowerBoostMoveScope(tooltip, moveInfo, tile) {
  if (!tooltip || tooltip.querySelector('.be-power-boost-scope')) return;
  const scope = powerBoostMoveScope(moveInfo, tile);
  if (!scope.length) return;
  const copy = text();
  const labels = scope.map((kind) => copy.powerBoostMoveLabels?.[kind]).filter(Boolean);
  const template = grantsNextSuperEffectiveBoost(moveInfo, tile)
    ? copy.powerBoostNextSuperEffective
    : copy.powerBoostAppliesTo;
  if (!labels.length || !template) return;
  const line = document.createElement('span');
  line.className = 'be-power-boost-scope';
  line.textContent = template.replace('{moves}', labels.join(' · '));
  tooltip.append(line);
}

function tooltipIncludesPercentage(tooltip, value) {
  if (!tooltip || !Number.isFinite(Number(value))) return false;
  const normalized = normalizeGridLabel(tooltip.textContent);
  return new RegExp(`(?:^|\\D)${Number(value)}\\s*%(?:$|\\D)`).test(normalized);
}

function appendAdditionalEffectChanceMultiplier(tooltip, multiplier) {
  if (!tooltip || !multiplier || tooltip.querySelector('.be-additional-effect-chance-multiplier')) return;
  const template = text().additionalEffectChanceMultiplier;
  if (!template) return;
  const line = document.createElement('span');
  line.className = 'be-additional-effect-chance-multiplier';
  line.textContent = template.replace('{value}', String(multiplier));
  tooltip.append(line);
}

function fieldDurationInfo(passiveId, englishDescription) {
  const description = String(englishDescription || '').normalize('NFKC');
  const extendsDuration = /extends the duration/i.test(description);
  const createsTimedField = [
    /makes the weather (?:sunny|rainy)/i,
    /causes (?:a sandstorm|a hailstorm|snow)/i,
    /turns the field of play(?:’s|'s) (?:terrain|zone) into/i,
    /applies [^.]*circle[^.]* to the allied field of play/i,
    /applies (?:the )?(?:physical damage reduction|special damage reduction|critical-hit defense|status condition defense|status move defense|stat reduction defense|move gauge acceleration|no stat increases) effect/i,
    /applies (?:the )?(?:fire|poison|rock|dark|steel) damage field/i,
  ].some((pattern) => pattern.test(description));
  if (!extendsDuration && !createsTimedField) return null;
  const level = Math.abs(Number(passiveId)) % 10;
  return {
    baseSeconds: 45,
    extensionSeconds: extendsDuration && level > 0 ? level * 10 : null,
  };
}

function appendFieldDuration(tooltip, moveInfo) {
  if (!tooltip || !moveInfo?.passiveId || tooltip.querySelector('.be-field-duration')) return;
  const englishDescription = passiveSkillDetails(moveInfo.passiveId, 'en')?.description;
  const duration = fieldDurationInfo(moveInfo.passiveId, englishDescription);
  if (!duration) return;
  const copy = text();
  const details = [copy.fieldDurationBase.replace('{value}', String(duration.baseSeconds))];
  if (duration.extensionSeconds) {
    details.push(copy.fieldDurationExtension.replace('{value}', String(duration.extensionSeconds)));
  }
  const line = document.createElement('span');
  line.className = 'be-field-duration';
  line.textContent = details.join(' · ');
  tooltip.append(line);
}

function appendDamageReduction(tooltip, moveInfo) {
  const description = passiveSkillDetails(moveInfo?.passiveId, 'en')?.description;
  const reduction = Number.isFinite(moveInfo?.damageReduction)
    ? moveInfo.damageReduction
    : damageReductionForPassiveId(moveInfo?.passiveId, description);
  if (!tooltip || !Number.isFinite(reduction) || tooltip.querySelector('.be-damage-reduction')) return;
  if (reduction < 0 || reduction > 100) return;
  const copy = text();
  const isRecoilReduction = Math.floor(Number(moveInfo?.passiveId) / 100) === 130204;
  const multiplierTemplate = isRecoilReduction
    ? copy.recoilDamageMultiplier
    : copy.remainingDamageMultiplier;
  if (!copy.damageReduction || !multiplierTemplate) return;
  const multiplier = Number(((100 - reduction) / 100).toFixed(2));
  const details = [];
  if (!tooltipIncludesPercentage(tooltip, reduction)) {
    details.push(copy.damageReduction.replace('{value}', String(reduction)));
  }
  details.push(multiplierTemplate.replace('{value}', String(multiplier)));
  const line = document.createElement('span');
  line.className = 'be-damage-reduction';
  line.textContent = details.join(' · ');
  if (isRecoilReduction && copy.recoilStacking) {
    const note = document.createElement('span');
    note.className = 'be-recoil-stacking';
    note.textContent = copy.recoilStacking;
    line.append(note);
  }
  tooltip.append(line);
}

function appendHealingBoost(tooltip, moveInfo) {
  const value = moveInfo?.healingBoost;
  if (!tooltip || !Number.isFinite(value) || tooltip.querySelector('.be-healing-boost')) return;
  if (tooltipIncludesPercentage(tooltip, value)) return;
  const template = text().healingBoost;
  if (!template) return;
  const line = document.createElement('span');
  line.className = 'be-healing-boost';
  line.textContent = template.replace('{value}', String(value));
  tooltip.append(line);
}

function appendStatusEffectReduction(tooltip, moveInfo) {
  const value = moveInfo?.statusEffectReduction;
  if (!tooltip || !Number.isFinite(value) || tooltip.querySelector('.be-status-effect-reduction')) return;
  if (tooltipIncludesPercentage(tooltip, value)) return;
  const template = text().statusEffectReduction;
  if (!template) return;
  const line = document.createElement('span');
  line.className = 'be-status-effect-reduction';
  line.textContent = template.replace('{value}', String(value));
  tooltip.append(line);
}

function requiredMoveLevel(tile) {
  return Math.max(1, Number(tile?.dataset.level) || 1);
}

function moveLevelIconUrl(level) {
  return `${MOVE_LEVEL_ICON_BASE}${Math.min(5, Math.max(1, Number(level) || 1))}.png`;
}

function appendRequiredMoveLevel(tooltip, tile) {
  if (!tooltip || tooltip.querySelector('.be-required-move-level')) return;
  const level = requiredMoveLevel(tile);
  const accessibleLabel = text().requiredMoveLevel.replace('{value}', String(level));
  const line = document.createElement('span');
  line.className = 'be-required-move-level';
  line.setAttribute('aria-label', accessibleLabel);
  line.title = accessibleLabel;
  const icon = document.createElement('img');
  icon.className = 'be-required-move-level-icon';
  icon.src = moveLevelIconUrl(level);
  icon.alt = accessibleLabel;
  line.append(icon);
  const title = tooltip.firstElementChild;
  const titleText = title?.querySelector('b') || title?.firstChild;
  if (title && titleText) title.insertBefore(line, titleText);
  else tooltip.prepend(line);
}

function normalizedMoveReference(value) {
  return normalizeGridLabel(value)
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\s'"‘’“”「」『』:：・･]/g, '');
}

function movesReferencedByTileName(tile, moveInfo) {
  const reference = normalizedMoveReference(tile?.dataset?.tileName);
  if (!reference) return [];
  const locale = language();
  const matches = (moveInfo?.moveCandidates || []).map((move) => ({
    move,
    name: normalizedMoveReference(moveNameByLocale[locale]?.get(move.moveId)),
  })).filter(({ name }) => name.length >= 2 && reference.includes(name));
  if (!matches.length) return [];

  // Prefer the most specific move name when one candidate name contains
  // another. This avoids adding unrelated move details for short names.
  const longestName = Math.max(...matches.map(({ name }) => name.length));
  return matches.filter(({ name }) => name.length === longestName).map(({ move }) => move);
}

function relatedMovesForTooltip(moveInfo, tile) {
  const explicitMoves = moveInfo?.relatedMoves?.filter((move) => move.moveId) || [];
  const relatedMoves = explicitMoves.length
    ? explicitMoves
    : movesReferencedByTileName(tile, moveInfo);
  return moveInfo?.recoversMoveUses
    ? relatedMoves.filter((relatedMove) => relatedMove.moveUses > 0)
    : relatedMoves;
}

function appendTriggerMoves(tooltip, moveInfo) {
  if (!tooltip || !moveInfo?.triggerMoves?.length || tooltip.querySelector('.be-trigger-moves')) return;
  const names = moveInfo.triggerMoves.map((move) => moveNameByLocale[language()]?.get(move.moveId))
    .filter(Boolean).map((name) => normalizeGridLabel(name).replace(/\s+/g, ' ').trim());
  if (!names.length) return;
  const block = document.createElement('p');
  block.className = 'be-trigger-moves';
  const heading = document.createElement('strong');
  heading.textContent = text().triggerMoves;
  const list = document.createElement('span');
  list.textContent = [...new Set(names)].join(' · ');
  block.append(heading, list);
  tooltip.append(block);
}

function appendRelatedMoveDescription(tooltip, moveInfo, tile) {
  if (!tooltip || !moveInfo || moveInfo.abilityType === 11
    || tooltip.querySelector('.be-related-move')) return;

  // MP-recovery effects can resolve a category or an entire move set. Only
  // limited-use moves can benefit, so unlimited moves must never be presented
  // as affected even when they are part of the resolved scope.
  const relatedMoves = relatedMovesForTooltip(moveInfo, tile);
  if (!relatedMoves.some((relatedMove) => relatedMove.moveId)) return;

  const moveDescriptionResolver = typeof window.getMoveDescr === 'function'
    ? window.getMoveDescr
    : (typeof getMoveDescr === 'function' ? getMoveDescr : null);
  const copy = text();
  if (moveInfo.targetsWholeMoveSet) {
    const block = document.createElement('p');
    block.className = 'be-affected-moves';
    const heading = document.createElement('strong');
    heading.textContent = copy.affectedMoves;
    block.append(heading);
    relatedMoves.forEach((relatedMove) => {
      const moveName = normalizeGridLabel(
        moveNameByLocale[language()].get(relatedMove.moveId) || relatedMove.moveId,
      ).replace(/\s+/g, ' ').trim();
      const row = document.createElement('span');
      const stats = [
        relatedMove.moveGaugeCost > 0 ? copy.moveGaugeCost.replace('{value}', String(relatedMove.moveGaugeCost)) : '',
        copy.moveUses.replace('{value}', String(relatedMove.moveUses)),
      ].filter(Boolean);
      row.textContent = [moveName, ...stats].join(' · ');
      block.append(row);
    });
    tooltip.append(block);
    return;
  }
  relatedMoves.forEach((relatedMove) => {
    const description = moveDescriptionResolver?.(Number(relatedMove.moveId));
    const moveName = moveNameByLocale[language()].get(relatedMove.moveId) || relatedMove.moveId;
    const stats = [
      relatedMove.movePower > 0 ? copy.movePower.replace('{value}', String(relatedMove.movePower)) : '',
      relatedMove.moveAccuracy > 0 ? copy.moveAccuracy.replace('{value}', String(relatedMove.moveAccuracy)) : '',
      relatedMove.moveGaugeCost > 0 ? copy.moveGaugeCost.replace('{value}', String(relatedMove.moveGaugeCost)) : '',
      relatedMove.moveUses > 0 ? copy.moveUses.replace('{value}', String(relatedMove.moveUses)) : '',
    ].filter(Boolean);

    const block = document.createElement('p');
    block.className = 'be-related-move';
    const name = document.createElement('strong');
    name.textContent = [copy.relatedMove.replace('{name}', moveName), ...stats].join(' · ');
    if (description && description !== 'undefined') {
      const detail = document.createElement('span');
      detail.textContent = description;
      block.append(name, detail);
    } else {
      block.append(name);
    }
    tooltip.append(block);
  });
}

function appendGridTooltipDetails(tile, moveInfo) {
  if (!detailedGridTooltipsEnabled) return;
  const tooltip = visibleGridTooltip();
  if (!tooltip) return;
  appendRequiredMoveLevel(tooltip, tile);
  appendPowerMultiplier(tooltip, moveInfo?.powerMultiplier);
  appendPowerBoostMoveScope(tooltip, moveInfo, tile);
  appendAdditionalEffectChanceMultiplier(tooltip, moveInfo?.additionalEffectChanceMultiplier);
  appendDamageReduction(tooltip, moveInfo);
  appendHealingBoost(tooltip, moveInfo);
  appendStatusEffectReduction(tooltip, moveInfo);
  appendFieldDuration(tooltip, moveInfo);
  appendTriggerMoves(tooltip, moveInfo);
  appendRelatedMoveDescription(tooltip, moveInfo, tile);
  repositionGridTooltip(tooltip, tile);
}

function gridTilePolygon(tile, grid) {
  // Brybry draws each tile twice: a visual group carrying data-cell-id, which
  // can hold decorative polygons, and a separate group with the same transform
  // whose polygon receives the pointer events. Only the latter is interactive.
  const transform = tile.getAttribute('transform');
  return Array.from(grid.querySelectorAll('g:not([data-cell-id]) > polygon'))
    .find((candidate) => candidate.parentElement?.getAttribute('transform') === transform);
}

function setupMoveTooltips() {
  const grid = document.getElementById('grid');
  if (!grid) return;
  grid.querySelectorAll('g[data-cell-id]').forEach((tile) => {
    const moveInfo = moveInfoByCellId.get(String(tile.dataset.cellId));
    const polygon = gridTilePolygon(tile, grid);
    if (!polygon || polygon.dataset.beMoveTooltipBound === 'true') return;
    polygon.dataset.beMoveTooltipBound = 'true';
    polygon.addEventListener('mouseenter', () => {
      tile.classList.add('be-move-level-hovered');
      appendGridTooltipDetails(tile, moveInfo);
    });
    polygon.addEventListener('mouseleave', () => tile.classList.remove('be-move-level-hovered'));
  });
}

function currentMoveLevel() {
  const activeLevels = [...document.querySelectorAll('[data-sync-level]')]
    .filter((control) => !getComputedStyle(control).backgroundImage.includes('level-off'))
    .map((control) => Number(control.dataset.syncLevel))
    .filter(Number.isFinite);
  return activeLevels.length ? Math.max(...activeLevels) : 1;
}

function maxEnergyCapForMoveLevel(level) {
  return 60 + Math.min(5, Math.max(1, Number(level) || 1)) * 2;
}

function updateMaxEnergyCapAvailability(level = currentMoveLevel()) {
  const maximum = maxEnergyCapForMoveLevel(level);
  const energyControls = [...document.querySelectorAll('input[name="energy-radio"]')];
  energyControls.forEach((control) => {
    const cap = Number(control.id.match(/^energy-(\d+)$/)?.[1]);
    control.disabled = Number.isFinite(cap) && cap > maximum;
  });

  const selected = energyControls.find((control) => control.checked);
  const selectedCap = Number(selected?.id.match(/^energy-(\d+)$/)?.[1]);
  if (selected && Number.isFinite(selectedCap) && selectedCap <= maximum) return;

  const fallback = document.getElementById(`energy-${maximum}`);
  if (fallback && !fallback.disabled && !fallback.checked) fallback.click();
}

function updateMoveLevelAvailability() {
  const level = currentMoveLevel();
  updateMaxEnergyCapAvailability(level);
  document.querySelectorAll('#grid g[data-cell-id]').forEach((tile) => {
    let shade = tile.querySelector('.be-move-level-shade');
    if (!shade) {
      shade = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      shade.classList.add('be-move-level-shade');
      shade.setAttribute('points', '17.25,0 51.75,0 69,30 51.75,60 17.25,60 0,30');
      tile.append(shade);
    }
    const unavailable = requiredMoveLevel(tile) > level;
    tile.classList.toggle('be-move-level-disabled', unavailable);
    tile.setAttribute('aria-disabled', String(unavailable));
  });
}

function setupMoveLevelAvailability() {
  if (!document.documentElement.dataset.beMoveLevelAvailability) {
    document.documentElement.dataset.beMoveLevelAvailability = 'true';
    document.addEventListener('click', (event) => {
      if (!event.target.closest?.('[data-sync-level]')) return;
      requestAnimationFrame(updateMoveLevelAvailability);
    }, true);
  }
  updateMoveLevelAvailability();
}

function responsiveGridScale({ naturalWidth, naturalHeight, tileScale, availableWidth, viewportWidth, viewportHeight, headerHeight }) {
  const widthScale = availableWidth / naturalWidth;
  if (viewportWidth < 700) return Math.min(1, widthScale);
  // Use the visible area below the fixed header, never the Grid's current
  // scroll position: that changes between refreshes and would resize the Grid.
  const availableHeight = Math.max(360, viewportHeight - headerHeight - 24);
  // Brybry may draw tiles larger than their 69x60 layout; cap the final tile
  // size rather than multiplying that enlargement.
  return Math.min(widthScale, availableHeight / naturalHeight, 2.25 / tileScale);
}

function resizeGrid() {
  if (!responsiveGridEnabled) return;
  const svg = document.querySelector('#gridDiv > svg');
  const gridDiv = svg?.parentElement;
  const wrapper = gridDiv?.parentElement;
  if (!svg || !gridDiv || !wrapper || gridDiv.dataset.beManualZoom === 'true') return;

  const naturalWidth = Number.parseFloat(svg.getAttribute('width')) || svg.viewBox.baseVal.width;
  const naturalHeight = Number.parseFloat(svg.getAttribute('height')) || svg.viewBox.baseVal.height;
  const availableWidth = Math.max(0, wrapper.clientWidth - 8);
  if (!naturalWidth || !naturalHeight || !availableWidth) return;

  const scale = responsiveGridScale({
    naturalWidth,
    naturalHeight,
    tileScale: naturalWidth / (svg.viewBox.baseVal?.width || naturalWidth),
    availableWidth,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    headerHeight: document.getElementById('headerBody')?.offsetHeight || 0,
  });

  // Brybry's own ResizeObserver keeps writing inline sizes. Stylesheet rules
  // marked !important read these variables, so the two never fight visibly.
  gridDiv.style.setProperty('--be-grid-scale', String(scale));
  gridDiv.style.setProperty('--be-grid-width', `${naturalWidth * scale}px`);
  gridDiv.style.setProperty('--be-grid-height', `${naturalHeight * scale}px`);
  gridDiv.classList.add('be-grid-scaled');
}

function setupResponsiveGrid() {
  const gridDiv = document.getElementById('gridDiv');
  const wrapper = gridDiv?.parentElement;
  const picker = wrapper?.parentElement;
  if (!gridDiv || !wrapper || !picker) return;

  if (!responsiveGridEnabled) {
    gridResizeObserver?.disconnect();
    gridResizeObserver = null;
    responsiveGrid = null;
    wrapper.classList.remove('be-grid-wrapper');
    picker.classList.remove('be-grid-picker');
    // Brybry's own inline size applies again once the override is gone.
    gridDiv.classList.remove('be-grid-scaled');
    return;
  }

  wrapper.classList.add('be-grid-wrapper');
  picker.classList.add('be-grid-picker');

  if (responsiveGrid !== wrapper) {
    gridResizeObserver?.disconnect();
    responsiveGrid = wrapper;
    gridResizeObserver = new ResizeObserver(() => requestAnimationFrame(resizeGrid));
    gridResizeObserver.observe(wrapper);
    // Hand sizing back to Brybry's pinch zoom until the next Grid is rendered.
    wrapper.addEventListener('touchstart', (event) => {
      if (event.touches.length !== 2) return;
      const zoomedGrid = document.getElementById('gridDiv');
      if (!zoomedGrid) return;
      zoomedGrid.dataset.beManualZoom = 'true';
      zoomedGrid.classList.remove('be-grid-scaled');
    }, { capture: true, passive: true });
  }
  if (!windowResizeBound) {
    windowResizeBound = true;
    window.addEventListener('resize', () => requestAnimationFrame(resizeGrid), { passive: true });
  }
  requestAnimationFrame(resizeGrid);
}

function moveSyncGridBeforeStats() {
  const documentGrid = document.getElementById('syncGridDiv');
  if (documentGrid) retainedSyncGridSection = documentGrid;
  const gridSection = documentGrid || retainedSyncGridSection;
  const activePairContent = [...document.querySelectorAll('.tabContent')]
    .find((section) => getComputedStyle(section).display !== 'none');
  if (!gridSection || !activePairContent) return;

  // Stats is the first section in every localized/form-specific pair panel.
  // Using structure instead of its translated heading keeps this language agnostic.
  const statsHeading = [...activePairContent.children]
    .find((child) => child.tagName === 'H2');
  if (!statsHeading || gridSection.nextElementSibling === statsHeading) return;
  activePairContent.insertBefore(gridSection, statsHeading);
}

function restoreSyncGridHome() {
  const documentGrid = document.getElementById('syncGridDiv');
  if (documentGrid) retainedSyncGridSection = documentGrid;
  const gridSection = documentGrid || retainedSyncGridSection;
  const content = document.getElementById('contentDiv');
  if (!gridSection || !content || gridSection.parentElement === content) return;
  content.append(gridSection);
}

function guardPairRenderer() {
  // Brybry downloads a pair's Grid data before rendering it, so setPairInfos()
  // can return long before renderPairInfos() empties #syncPairDiv. Guard the
  // synchronous renderer; older page versions only expose setPairInfos().
  const rendererName = typeof window.renderPairInfos === 'function' ? 'renderPairInfos' : 'setPairInfos';
  const pairRenderer = window[rendererName];
  if (typeof pairRenderer !== 'function' || pairRenderer.beGridGuard) return;

  function guardedPairRenderer(...args) {
    // The Grid is temporarily placed inside the element Brybry empties, so it
    // must be returned home immediately before every pair render. Doing so only
    // on navigation is too early: a refresh during the download moves it back.
    restoreSyncGridHome();
    const result = pairRenderer.apply(this, args);
    renderedPairId = String(args[0] || '');
    selectFinalBattleForm(args[0]);
    return result;
  }

  guardedPairRenderer.beGridGuard = true;
  window[rendererName] = guardedPairRenderer;
}

function selectFinalBattleForm(pairId) {
  if (!finalBattleFormEnabled || !pairId || typeof window.switchTab !== 'function') return;
  const url = new URL(location.href);
  // A shared link or a manual choice takes precedence over the default.
  if (url.searchParams.get('pair') === String(pairId)
      && ['monsterId', 'baseId', 'formId'].every((key) => url.searchParams.has(key))) return;
  const tabs = Array.from(document.querySelectorAll('#syncPairDiv .tab > .tabLinks'));
  const active = tabs.find((tab) => tab.classList.contains('active'));
  const baseMatch = active?.id.match(/^btn-(\d+)-(\d+)-(\d+)$/);
  if (!baseMatch) return;
  // Evolution tabs have different monster IDs. A single tab alongside the
  // final monster's base tab is its one unambiguous battle variation.
  const variations = tabs.filter((tab) => tab !== active && tab.id.startsWith(`btn-${baseMatch[1]}-`));
  if (variations.length !== 1) return;
  const match = variations[0].id.match(/^btn-(\d+)-(\d+)-(\d+)$/);
  if (!match) return;
  window.switchTab(match[1], match[2], match[3], false);
}

function setupSectionOrdering() {
  const root = document.documentElement;
  if (!root) return;
  if (!root.dataset.beSectionOrdering) {
    root.dataset.beSectionOrdering = 'true';
    // Brybry replaces the active pair content during a selection change. Move
    // the shared Grid back to its stable host before that replacement happens,
    // then the mutation refresh will place it before the new Stats section.
    // Its picker and browser-history paths rebuild the pair directly without
    // dispatching a select change, so cover those navigation paths as well.
    document.addEventListener('change', (event) => {
      if (event.target.id === 'syncPairSelect') restoreSyncGridHome();
    }, true);
    document.addEventListener('click', (event) => {
      if (event.target.closest?.('#pairSearchResults > li')) restoreSyncGridHome();
      if (event.target.closest?.('.tabLinks')) requestAnimationFrame(moveSyncGridBeforeStats);
    }, true);
    window.addEventListener('popstate', restoreSyncGridHome, true);
  }
  moveSyncGridBeforeStats();
}
