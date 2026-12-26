import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { buildUserscript } from './build.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(projectRoot, 'brybry-enhancer.user.js');
const committedOutput = await readFile(outputPath, 'utf8');
const rebuiltOutput = await buildUserscript({ write: false });
const packageManifest = JSON.parse(await readFile(path.join(projectRoot, 'package.json'), 'utf8'));
const packageLock = JSON.parse(await readFile(path.join(projectRoot, 'package-lock.json'), 'utf8'));
const metadataSource = await readFile(path.join(projectRoot, 'src/metadata.txt'), 'utf8');
const metadataVersion = metadataSource.match(/^\/\/ @version\s+(\S+)$/m)?.[1];

if (!metadataVersion) throw new Error('src/metadata.txt is missing a valid @version value.');
const versionConfigSource = await readFile(path.join(projectRoot, 'src/config.js'), 'utf8');
const displayedVersion = versionConfigSource.match(/^const ENHANCER_VERSION = '([^']+)';$/m)?.[1];
if (displayedVersion !== metadataVersion) {
  throw new Error(`Version mismatch: src/config.js displays ${displayedVersion || 'no version'}, but src/metadata.txt is ${metadataVersion}.`);
}
for (const [location, version] of [
  ['package.json', packageManifest.version],
  ['package-lock.json', packageLock.version],
  ['package-lock.json root package', packageLock.packages?.['']?.version],
]) {
  if (version !== metadataVersion) {
    throw new Error(`Version mismatch: src/metadata.txt is ${metadataVersion}, but ${location} is ${version}.`);
  }
}

if (!committedOutput.startsWith('// ==UserScript==\n')) {
  throw new Error('Generated userscript metadata header is missing or is not at byte zero.');
}
if (!committedOutput.includes('// ==/UserScript==')) {
  throw new Error('Generated userscript metadata footer is missing.');
}
new vm.Script(committedOutput, { filename: 'brybry-enhancer.user.js' });
if (committedOutput !== rebuiltOutput) {
  throw new Error('brybry-enhancer.user.js is stale. Run npm run build and commit the generated file.');
}

const compatibilityContract = [
  'brybry-enhancer-picker-preferences',
  'brybry-enhancer-sync-grid-builds',
  'brybry-enhancer-spoiler-redirect',
  './data/proto/Trainer.json',
  './data/proto/Move.json',
  './data/proto/AbilityPanel.json',
  './data/proto/PassiveSkillChild.json',
  '#pairSearchModal',
  'syncPairSelect',
  'syncGridDiv',
  'lastReleasedPairs',
];
for (const requiredValue of compatibilityContract) {
  if (!committedOutput.includes(requiredValue)) {
    throw new Error(`Compatibility contract value is missing: ${requiredValue}`);
  }
}
for (const metadataValue of [
  '// @homepageURL  https://github.com/charlie5188/brybry-pokemas-enhancer',
  '// @downloadURL  https://raw.githubusercontent.com/charlie5188/brybry-pokemas-enhancer/main/brybry-enhancer.user.js',
  '// @updateURL    https://raw.githubusercontent.com/charlie5188/brybry-pokemas-enhancer/main/brybry-enhancer.user.js',
]) {
  if (!committedOutput.includes(metadataValue)) throw new Error(`Release metadata is missing: ${metadataValue}`);
}

const stateSource = await readFile(path.join(projectRoot, 'src/state.js'), 'utf8');
for (const defaultValue of [
  "let sortCriterion = 'updated';",
  "let sortDirection = 'desc';",
  "let viewMode = 'icons';",
  'let spoilerProtectionEnabled = false;',
]) {
  if (!stateSource.includes(defaultValue)) throw new Error(`Default behavior changed: ${defaultValue}`);
}

const settingsStorageSource = await readFile(path.join(projectRoot, 'src/storage.js'), 'utf8');
for (const preference of [
  'gridBuildMemory',
  'zeroEnergyReset',
  'detailedGridTooltips',
  'responsiveGrid',
  'finalBattleForm',
]) {
  assert.match(settingsStorageSource, new RegExp(`preferences\\.${preference} !== false`), `${preference} must preserve the current enabled-by-default behavior.`);
  assert.match(settingsStorageSource, new RegExp(`${preference}: `), `${preference} must be saved with picker preferences.`);
}
const settingsSource = await readFile(path.join(projectRoot, 'src/spoiler-protection.js'), 'utf8');
for (const setting of [
  'gridBuildMemory',
  'zeroEnergyReset',
  'detailedGridTooltips',
  'responsiveGrid',
  'finalBattleForm',
]) {
  assert.match(settingsSource, new RegExp(`copy\\.${setting}`), `${setting} must be exposed in the settings menu.`);
}

const supportedLocales = ['en', 'fr', 'de', 'es', 'it', 'ja', 'ko', 'zh'];
const localeSource = await readFile(path.join(projectRoot, 'src/i18n.js'), 'utf8');
for (const locale of supportedLocales) {
  if (!localeSource.includes(`  ${locale}: {`)) throw new Error(`UI locale is missing: ${locale}`);
  for (const kind of ['skills', 'moves']) {
    const abbreviationPath = path.join(projectRoot, `src/data/pomatools-abbreviations/${locale}-${kind}.json`);
    const abbreviations = JSON.parse(await readFile(abbreviationPath, 'utf8'));
    if (!Object.keys(abbreviations).length) throw new Error(`PomaTools abbreviation data is empty: ${locale}-${kind}`);
  }
}

const parserSource = await readFile(path.join(projectRoot, 'src/data/template-parser.js'), 'utf8');
const parserContext = {};
vm.createContext(parserContext);
vm.runInContext(`${parserSource}\nthis.createBrybryTemplateResolverForCheck = createBrybryTemplateResolver; this.matchDocumentsForCheck = brybryDocumentsMatchPatterns; this.masterPassiveKindForCheck = brybryMasterPassiveKind;`, parserContext);
const parameterEntry = (id, values) => Object.fromEntries([
  ['id', id],
  ...values.flatMap((value, index) => [[`param${index * 2 + 1}`, value === null ? '-1' : '1'], [`param${index * 2 + 2}`, value ?? '']]),
]);
const circleParts = {
  999281: 'Increases the [Name:ReferencedMessageTag Idx="7" ] by [Digit:1digit Idx="8" ] [EN:Qty Ref="8" S="rank" P="ranks" ].',
  999287: 'Applies [Name:ReferencedMessageTag Idx="9" ] to the allied field of play.',
};
const circleDescriptions = {
  8206: '[Name:MoveDescriptionPartsIdTag Idx="999281" ] [Name:MoveDescriptionPartsIdTag Idx="999287" ]',
  8201: '[Name:MoveDescriptionPartsIdTag Idx="999281" ] [Name:MoveDescriptionPartsIdTag Idx="999287" ]',
  8202: '[Name:MoveDescriptionPartsIdTag Idx="999287" ]',
  2: 'No additional effect.',
};
const circleParameters = new Map([
  ['8206', parameterEntry('8206', ['10', 'per_5', '20020003', '10', 'per_3', '40', '14', '40000228', '1', '40000369'])],
  ['8201', parameterEntry('8201', ['10', 'per_5', '20020001', '10', 'per_3', '40', '14', '40000229', '1', '40000364'])],
  ['8202', parameterEntry('8202', ['per_5', '10', '20020001', 'per_5', 'per_5', '20', '25', '1', '40000229', '40000365'])],
]);
const circleResolver = parserContext.createBrybryTemplateResolverForCheck({
  parametersById: circleParameters,
  numbers: { 1: 'one', 10: '10', per_5: '5', per_3: '3', 40: '40', 14: '14' },
  referencedMessages: {
    40000228: 'Physical Moves ↑ Next effect',
    40000229: 'Special Moves ↑ Next effect',
    40000369: 'Hoenn Circle (Physical)',
    40000364: 'Kanto Circle (Special)',
    40000365: 'Kanto Circle (Defensive)',
  },
  moveNames: {}, passiveNames: {}, passiveNameParts: {}, moveDescriptions: circleDescriptions,
  moveDescriptionParts: circleParts, passiveDescriptions: {}, passiveDescriptionParts: {},
});
const knownPairs = [
  { trainerId: '10019900000', moveId: '8206', circle: 'physical' },
  { trainerId: '10110900000', moveId: '8201', circle: 'special' },
  { trainerId: '10015000001', moveId: '8202', circle: 'defensive' },
  { trainerId: '10000000000', moveId: '2', circle: null },
];
for (const pair of knownPairs) {
  const resolved = circleResolver.resolveMoveDescription(pair.moveId).toLowerCase();
  assert.equal(resolved.includes('circle'), Boolean(pair.circle), `${pair.trainerId}: broad Circle match`);
  for (const type of ['physical', 'special', 'defensive']) {
    assert.equal(resolved.includes(`circle (${type})`), pair.circle === type, `${pair.trainerId}: ${type} Circle match`);
  }
}
assert.match(
  circleResolver.resolvePlaceholders('missing', 'Keeps [Name:ReferencedMessageTag Idx="0" ] safely.'),
  /\[Name:ReferencedMessageTag/,
  'Unresolved placeholders must be preserved for safe fallback.',
);
const sleepInflictionPatterns = [['puts', 'target', 'sleep'], ['putting', 'target', 'sleep'], ['puts', 'opposing', 'sleep']];
assert.equal(parserContext.matchDocumentsForCheck(['Puts the target to sleep.'], sleepInflictionPatterns), true);
assert.equal(parserContext.matchDocumentsForCheck(['Prevents all allied sync pairs from falling asleep.'], sleepInflictionPatterns), false);
const trapInflictionPatterns = [['leaves', 'target', 'trapped'], ['leaving', 'target', 'trapped'], ['leaves', 'opposing', 'trapped']];
assert.equal(parserContext.matchDocumentsForCheck(['Leaves the target trapped.'], trapInflictionPatterns), true);
assert.equal(parserContext.matchDocumentsForCheck([
  'Raises the chance of inflicting the flinching, confused, or trapped condition with the additional effects of moves.',
  'Removes the trapped condition from the user.',
], trapInflictionPatterns), false, 'Trap modifiers and self-cleansing must not count as trap infliction.');
const mortalSpinDocument = 'Mortal Spin Leaves the target poisoned. Removes a damage field from the allied field of play. Removes the trapped condition from the user.';
assert.equal(
  parserContext.matchDocumentsForCheck([mortalSpinDocument], trapInflictionPatterns),
  false,
  'Terms from separate effects of Mortal Spin must not combine into trap infliction.',
);
assert.equal(
  parserContext.matchDocumentsForCheck([mortalSpinDocument], [['leaves', 'target', 'poisoned']]),
  true,
  'Sentence-level matching must preserve Mortal Spin’s real poison capability.',
);
const capabilityPatternChecks = [
  ['poison', [['leaves', 'target', 'poisoned']], 'Leaves the target poisoned.'],
  ['burn', [['leaves', 'target', 'burned']], 'Leaves the target burned.'],
  ['paralysis', [['leaves', 'target', 'paralyzed']], 'Leaves the target paralyzed.'],
  ['sleep', [['puts', 'target', 'sleep']], 'Puts the target to sleep.'],
  ['freeze', [['leaves', 'target', 'frozen']], 'Leaves the target frozen.'],
  ['flinch', [['makes', 'target', 'flinch']], 'Makes the target flinch.'],
  ['confusion', [['leaves', 'target', 'confused']], 'Leaves the target confused.'],
  ['trap', trapInflictionPatterns, 'Leaves the target trapped.'],
];
const nonInflictingDocuments = [
  'Raises the chance of inflicting status conditions with the additional effects of the user’s moves.',
  'Raises the chance of inflicting the flinching, confused, or trapped condition with the additional effects of the user’s moves.',
  'Removes all status conditions from the user.',
  'Removes the flinching, confused, and trapped conditions from the user.',
  'Prevents the user from getting poisoned, burned, paralyzed, frozen, or falling asleep.',
  'Prevents the user from flinching, becoming confused, or becoming trapped.',
];
for (const [name, patterns, positiveDocument] of capabilityPatternChecks) {
  assert.equal(parserContext.matchDocumentsForCheck([positiveDocument], patterns), true, `${name}: explicit infliction must match.`);
  assert.equal(
    parserContext.matchDocumentsForCheck(nonInflictingDocuments, patterns),
    false,
    `${name}: modifiers, cleansing, and prevention must not count as infliction.`,
  );
}
const dataIndexSource = await readFile(path.join(projectRoot, 'src/data/index.js'), 'utf8');
assert.match(dataIndexSource, /function pomaTemplateValue\(/, 'Passive-skill search needs pomaTemplateValue after the on-tile labels were removed.');
assert.match(
  dataIndexSource,
  /pairSkillSearchDocuments\(pair, categoryLocale, false\)/,
  'Capability filters must only evaluate directly owned passives, not implementation child effects.',
);
const pickerSource = await readFile(path.join(projectRoot, 'src/picker/index.js'), 'utf8');
assert.doesNotMatch(pickerSource, /filterMatchMode|be-filter-match-mode/, 'The removed global match-mode setting must not return.');
assert.match(
  pickerSource,
  /groupIncludedFilterEntries\(included\)[\s\S]{0,360}appendOperator\('&'\)[\s\S]{0,260}appendOperator\('\('\)[\s\S]{0,260}appendOperator\('\|'\)[\s\S]{0,260}appendOperator\('\)'\)/,
  'Active filters must show AND between groups, OR inside a group, and parentheses around mixed operations.',
);
assert.match(pickerSource, /appendPairFallbackImages\(images, fallbackIcons\)/, 'Missing pair icons must fall back to a trainer and Pokemon composition.');
assert.match(pickerSource, /imagePath\.endsWith\('\/data\/icons\/trainers\/unknown\.png'\)/, 'The floating picker action must detect Brybry\'s unknown pair placeholder.');
assert.match(pickerSource, /appendPairFallbackImages\(container, pairFallbackIcons\(trainer\)\)/, 'The floating picker action must reuse the trainer and Pokemon fallback.');

const sectionOrderingGridSource = await readFile(path.join(projectRoot, 'src/grid/index.js'), 'utf8');
const indexSource = await readFile(path.join(projectRoot, 'src/index.js'), 'utf8');
assert.match(
  indexSource,
  /async function bootstrap\(\) \{[\s\S]*?setupSectionOrdering\(\);[\s\S]*?if \(!\(await preflightSpoilerProtection\(\)\)\) return;/,
  'Section ordering must be installed before asynchronous startup so its popstate handler runs before Brybry replaces pair content.',
);
const sectionOrderingDocumentListeners = new Map();
const sectionOrderingWindowListeners = new Map();
const statsHeadingForCheck = { tagName: 'H2' };
const gridSectionForCheck = { parentElement: null, nextElementSibling: null };
const gridHomeForCheck = {
  append(node) {
    node.parentElement = this;
    node.nextElementSibling = null;
  },
};
const activePairContentForCheck = {
  children: [statsHeadingForCheck],
  insertBefore(node, heading) {
    assert.equal(heading, statsHeadingForCheck);
    node.parentElement = this;
    node.nextElementSibling = heading;
    this.children = [node, heading];
  },
};
const sectionOrderingContext = {
  document: {
    documentElement: { dataset: {} },
    getElementById(id) {
      if (id === 'syncGridDiv') return gridSectionForCheck;
      if (id === 'contentDiv') return gridHomeForCheck;
      return null;
    },
    querySelectorAll(selector) {
      return selector === '.tabContent' ? [activePairContentForCheck] : [];
    },
    addEventListener(type, callback, capture) {
      sectionOrderingDocumentListeners.set(type, { callback, capture });
    },
  },
  window: {
    addEventListener(type, callback, capture) {
      sectionOrderingWindowListeners.set(type, { callback, capture });
    },
  },
  getComputedStyle: () => ({ display: 'block' }),
  requestAnimationFrame: (callback) => callback(),
  finalBattleFormEnabled: false,
  URL,
};
vm.createContext(sectionOrderingContext);
vm.runInContext(
  `${sectionOrderingGridSource}\nthis.setupSectionOrderingForCheck = setupSectionOrdering; this.moveSyncGridBeforeStatsForCheck = moveSyncGridBeforeStats; this.guardPairRendererForCheck = guardPairRenderer; this.selectFinalBattleFormForCheck = selectFinalBattleForm; this.gridTilePolygonForCheck = gridTilePolygon; this.responsiveGridScaleForCheck = responsiveGridScale;`,
  sectionOrderingContext,
);
sectionOrderingContext.setupSectionOrderingForCheck();
assert.equal(gridSectionForCheck.parentElement, activePairContentForCheck, 'The Grid must initially move before Stats.');
const pairResultClickListener = sectionOrderingDocumentListeners.get('click');
assert.equal(pairResultClickListener?.capture, true, 'Pair-result navigation must be intercepted before Brybry rebuilds the pair.');
pairResultClickListener.callback({
  target: { closest: (selector) => (selector === '#pairSearchResults > li' ? {} : null) },
});
assert.equal(gridSectionForCheck.parentElement, gridHomeForCheck, 'A picker result click must return the shared Grid to its stable host.');
sectionOrderingContext.moveSyncGridBeforeStatsForCheck();
const historyListener = sectionOrderingWindowListeners.get('popstate');
assert.equal(historyListener?.capture, true, 'History navigation must be intercepted before Brybry rebuilds the pair.');
historyListener.callback();
assert.equal(gridSectionForCheck.parentElement, gridHomeForCheck, 'History navigation must return the shared Grid to its stable host.');
sectionOrderingContext.moveSyncGridBeforeStatsForCheck();
let guardedRendererCalls = 0;
sectionOrderingContext.window.setPairInfos = () => { guardedRendererCalls += 1; };
sectionOrderingContext.guardPairRendererForCheck();
sectionOrderingContext.window.setPairInfos('next-pair');
assert.equal(guardedRendererCalls, 1, 'The guarded pair renderer must preserve Brybry\'s original render call.');
assert.equal(gridSectionForCheck.parentElement, gridHomeForCheck, 'Every direct pair render must return the Grid to its stable host before Brybry clears pair content.');
// Brybry now renders after an asynchronous download. A refresh in between moves
// the Grid back into the pair content, so the actual renderer must be guarded.
let gridParentDuringRender = null;
sectionOrderingContext.window.setPairInfos = () => {};
sectionOrderingContext.window.renderPairInfos = () => { gridParentDuringRender = gridSectionForCheck.parentElement; };
sectionOrderingContext.guardPairRendererForCheck();
sectionOrderingContext.window.setPairInfos('async-pair');
sectionOrderingContext.moveSyncGridBeforeStatsForCheck();
assert.equal(gridSectionForCheck.parentElement, activePairContentForCheck, 'A refresh during the download must be able to move the Grid.');
sectionOrderingContext.window.renderPairInfos('async-pair');
assert.equal(gridParentDuringRender, gridHomeForCheck, 'The Grid must be home when a delayed pair render clears pair content.');
assert.equal(sectionOrderingContext.renderedPairId, 'async-pair', 'The guard must record which pair is on screen.');
// Decorative polygons inside a visual tile share the interactive polygon's
// transform, so the lookup must only consider groups without data-cell-id.
const tileForCheck = { getAttribute: () => 'translate(1, 2)' };
const interactivePolygonForCheck = { parentElement: { getAttribute: () => 'translate(1, 2)' } };
const otherPolygonForCheck = { parentElement: { getAttribute: () => 'translate(9, 9)' } };
const polygonGridForCheck = {
  querySelectorAll(selector) {
    assert.equal(selector, 'g:not([data-cell-id]) > polygon', 'Decorative tile polygons must be excluded.');
    return [otherPolygonForCheck, interactivePolygonForCheck];
  },
};
assert.equal(
  sectionOrderingContext.gridTilePolygonForCheck(tileForCheck, polygonGridForCheck),
  interactivePolygonForCheck,
  'A tile must resolve to its own interactive polygon.',
);
const gridSizeForCheck = {
  naturalWidth: 639, naturalHeight: 990, tileScale: 1.5, availableWidth: 650,
  viewportWidth: 1024, viewportHeight: 768, headerHeight: 62,
};
const gridScaleForCheck = (overrides) => sectionOrderingContext.responsiveGridScaleForCheck({ ...gridSizeForCheck, ...overrides });
assert.ok(990 * gridScaleForCheck() <= 768 - 62, 'A tall Grid must shrink to fit below the header.');
assert.ok(639 * gridScaleForCheck({ availableWidth: 400 }) <= 400, 'A Grid must never exceed the available width.');
assert.equal(gridScaleForCheck({ availableWidth: 9000, viewportWidth: 9000, viewportHeight: 9000 }), 1.5, 'Tiles must not exceed 2.25 times their layout size.');
assert.equal(gridScaleForCheck({ viewportWidth: 600, availableWidth: 9000 }), 1, 'Narrow screens must not enlarge the Grid.');
const selectedFormsForCheck = [];
sectionOrderingContext.finalBattleFormEnabled = true;
sectionOrderingContext.location = { href: 'https://pokemon.brybry.ch/masters/duo.html?pair=42' };
sectionOrderingContext.window.switchTab = (...args) => selectedFormsForCheck.push(args);
sectionOrderingContext.document.querySelectorAll = () => [
  { id: 'btn-100-10-0', classList: { contains: () => true } },
  { id: 'btn-100-20-0', classList: { contains: () => false } },
];
sectionOrderingContext.selectFinalBattleFormForCheck('42');
assert.equal(selectedFormsForCheck.length, 1, 'One clear battle variation must open automatically.');
assert.equal(selectedFormsForCheck[0][1], '20', 'The variation tab must be selected even when formId is zero.');
sectionOrderingContext.location.href += '&monsterId=100&baseId=10&formId=0';
sectionOrderingContext.selectFinalBattleFormForCheck('42');
assert.equal(selectedFormsForCheck.length, 1, 'An explicit linked form must take precedence.');
sectionOrderingContext.location.href = 'https://pokemon.brybry.ch/masters/duo.html?pair=42';
sectionOrderingContext.document.querySelectorAll = () => [
  { id: 'btn-100-10-0', classList: { contains: () => true } },
  { id: 'btn-100-20-0', classList: { contains: () => false } },
  { id: 'btn-100-30-0', classList: { contains: () => false } },
];
sectionOrderingContext.selectFinalBattleFormForCheck('42');
assert.equal(selectedFormsForCheck.length, 1, 'Ambiguous battle variations must keep the base form.');

const pickerLogicContext = {};
new vm.Script(`
  const ROLE_FAMILIES = [];
  const SKILL_FILTER_CATEGORIES = [
    { value: 'weather', labels: { en: 'Weather', ja: '天気' } }, { value: 'zone' },
    { value: 'sunnyWeather', detailOf: 'weather', labels: { en: 'Sunny', ja: '晴れ' } },
    { value: 'statUp' }, { value: 'status' }, { value: 'masterPassive' },
  ];
  let selectedTypes = new Set();
  let selectedMoveTypes = new Set();
  let selectedRoles = new Set();
  let selectedWeaknesses = new Set();
  let selectedRarities = new Set();
  let selectedAcquisitions = new Set();
  let selectedExclusivities = new Set();
  let selectedRegions = new Set();
  let selectedExRoles = new Set();
  let selectedRoleCombinations = new Set();
  let selectedSuperawakening = new Set();
  let selectedTrainerGroups = new Set();
  let selectedFashion = new Set();
  let selectedOther = new Set();
  let selectedSkillIds = new Set();
  let selectedSkillCategories = new Set();
  let excludedFilters = new Map();
  let excludedSkillCategories = new Set();
  const normalizeSearchText = (value) => String(value || '').toLowerCase();
  const pairSkillIds = (pair) => new Set(pair.skillIds || []);
  const pairMatchesSkillCategory = (pair, category) => (pair.skillCategories || []).includes(category.value);
  ${pickerSource}
  globalThis.setFiltersForCheck = (filters = {}) => {
    selectedTypes = new Set(filters.type || []);
    selectedMoveTypes = new Set(filters.moveType || []);
    selectedRoles = new Set(filters.role || []);
    selectedWeaknesses = new Set(filters.weakness || []);
    selectedRarities = new Set(filters.rarity || []);
    selectedAcquisitions = new Set(filters.acquisition || []);
    selectedExclusivities = new Set(filters.exclusivity || []);
    selectedRegions = new Set(filters.region || []);
    selectedExRoles = new Set(filters.exRole || []);
    selectedRoleCombinations = new Set(filters.roleCombination || []);
    selectedSuperawakening = new Set(filters.superawakening || []);
    selectedTrainerGroups = new Set(filters.trainerGroup || []);
    selectedFashion = new Set(filters.fashion || []);
    selectedOther = new Set(filters.other || []);
    selectedSkillIds = new Set(filters.skill || []);
    selectedSkillCategories = new Set(filters.skillCategory || []);
    excludedFilters = new Map(Object.entries(filters.excluded || {}).map(([group, values]) => [group, new Set(values)]));
    excludedSkillCategories = new Set(filters.excludedSkillCategory || []);
  };
  globalThis.pairMatchesForCheck = (pair) => pairMatches(pair, '', 'en');
  globalThis.groupEntriesForCheck = (entries) => groupIncludedFilterEntries(entries)
    .map((group) => group.map((entry) => entry.value));
  globalThis.shouldParenthesizeForCheck = (groupSize, totalTerms) => shouldParenthesizeIncludedFilterGroup(
    Array.from({ length: groupSize }),
    totalTerms,
  );
  globalThis.activeFilterLabelForCheck = activeFilterLabel;
  globalThis.activeSkillCategoryLabelForCheck = activeSkillCategoryLabel;
`, { filename: 'picker-logic-check.js' }).runInNewContext(pickerLogicContext);

assert.equal(pickerLogicContext.shouldParenthesizeForCheck(2, 2), true, 'OR groups joined to another term must be parenthesized.');
assert.equal(pickerLogicContext.shouldParenthesizeForCheck(2, 1), false, 'A standalone OR group must not add unnecessary parentheses.');
assert.equal(pickerLogicContext.shouldParenthesizeForCheck(1, 2), false, 'A single-value term must not be parenthesized.');
assert.equal(
  pickerLogicContext.activeFilterLabelForCheck('exRole', 'Support', { exRole: 'EX role' }),
  'EX role: Support',
  'EX role tags must preserve their filter context outside the accordion.',
);
assert.equal(
  pickerLogicContext.activeFilterLabelForCheck('weakness', 'Fire', { weakness: 'Weakness' }),
  'Weakness: Fire',
  'Type-like tags must identify which type dimension they filter.',
);
assert.equal(
  pickerLogicContext.activeFilterLabelForCheck('region', 'Kanto', { region: 'Region' }),
  'Kanto',
  'Self-explanatory tags must stay concise.',
);
assert.equal(
  pickerLogicContext.activeSkillCategoryLabelForCheck('sunnyWeather', 'ja'),
  '天気: 晴れ',
  'Skill-detail tags must retain the parent category that gives their compact label meaning.',
);

const pairForFilterLogicCheck = {
  name: 'Test Pair',
  trainer: { type: 1, role: 3, weakness: 2, rarity: 5, scoutMethod: 1, exclusivity: 2 },
  region: 'kanto',
  exRoleFamily: 'support',
  roleCombination: 'support-sprint',
  hasSuperawakening: true,
  moveTypes: ['1'],
  teamSkillTags: ['group-a'],
  skillIds: ['skill-b'],
  skillCategories: ['weather'],
};
pickerLogicContext.setFiltersForCheck({ type: ['1', '2'] });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), true, 'Values inside Type must use OR.');
pickerLogicContext.setFiltersForCheck({ type: ['1', '2'], role: ['2'] });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), false, 'Different filter groups must use AND.');
pickerLogicContext.setFiltersForCheck({ acquisition: ['2'], exclusivity: ['2'] });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), true, 'Acquisition choices shown in one section must use OR.');
pickerLogicContext.setFiltersForCheck({ skillCategory: ['weather', 'zone'] });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), true, 'Skill filters in one accordion must use OR.');
pickerLogicContext.setFiltersForCheck({ skillCategory: ['weather', 'zone', 'statUp'] });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), false, 'Separate skill accordions must use AND.');
pickerLogicContext.setFiltersForCheck({ skill: ['skill-a', 'skill-b'] });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), true, 'Selected passive skills must use OR inside their group.');
pickerLogicContext.setFiltersForCheck({ excluded: { type: ['1'] } });
assert.equal(pickerLogicContext.pairMatchesForCheck(pairForFilterLogicCheck), false, 'Excluded values must remain mandatory exclusions.');
assert.equal(
  JSON.stringify(pickerLogicContext.groupEntriesForCheck([
    { group: 'type', value: '1' }, { group: 'role', value: '3' }, { group: 'type', value: '2' },
  ])),
  JSON.stringify([['1', '2'], ['3']]),
  'Active filter tags must stay grouped even when selections were made in an interleaved order.',
);
assert.match(pickerSource, /\['sync-countdown-reduction', copy\.sortSyncCountdownReduction\]/, 'Sync countdown reduction must be available as a sort option.');
const syncCountdownReductionSource = await readFile(path.join(projectRoot, 'src/data/index.js'), 'utf8');
assert.match(syncCountdownReductionSource, /function pairSyncCountdownReduction\(pair\)/, 'Sync countdown reduction must be calculated from pair skills.');
assert.match(syncCountdownReductionSource, /addSkillEntry\(syncCountdownIndex, trainer\.trainerId, variation/, 'Theoretical sync countdown totals must include reachable form passives.');
assert.match(syncCountdownReductionSource, /theoreticalMoveIndex\.get\(String\(trainer\.trainerId\)\)\?\.add/, 'Theoretical sync countdown totals must include reachable form moves.');
assert.match(syncCountdownReductionSource, /pair\.trainer\.role\) === 4 \|\| Number\(pair\.exRole\) === 4/, 'Sprint main and EX roles must include their built-in three-count sync reduction.');
assert.match(syncCountdownReductionSource, /P変化技使用時 BC加速/, 'Theoretical totals must multiply guaranteed Pokemon status-move reductions by their uses.');
assert.match(syncCountdownReductionSource, /初B技後 S技 回数回復/, 'Theoretical totals must include one-time Syncro move-use recovery.');
assert.match(syncCountdownReductionSource, /function moveSyncCountdownReduction/, 'Theoretical totals must include guaranteed countdown reduction on limited-use moves.');
assert.match(syncCountdownReductionSource, /function moveSyncCountdownReductionUses/, 'Form-replaced move effects must cap their countdown-producing uses.');
assert.match(syncCountdownReductionSource, /afterReplacement\) === 0\) return Math\.min\(availableUses, 1\)/, 'A form replacement that removes countdown reduction must leave only one reducing use.');
assert.match(syncCountdownReductionSource, /maximum reduction is/, 'Ideal-party countdown totals must honor an explicit maximum reduction.');
assert.match(syncCountdownReductionSource, /co-op battle/, 'Standard-battle countdown totals must exclude mutually exclusive co-op alternatives.');
assert.match(syncCountdownReductionSource, /one\|two\|three/, 'Sync countdown reduction must parse written countdown values, not chance ranks.');
const syncCountdownText = 'Has a chance (90%) of reducing the user’s sync move countdown by one when the user’s move is successful. Reduces the sync move countdown by 2 the first time its sync move is used.';
const syncCountdownTotal = [...syncCountdownText.matchAll(/reduc(?:es|ing)\b[^.!?]*?\b(?:sync move countdown|sync countdown)\s+by\s+(one|two|three|four|five|six|seven|eight|nine|\d+)/gi)]
  .reduce((total, match) => total + ({ one: 1, two: 2, three: 3 }[match[1].toLowerCase()] || Number(match[1]) || 0), 0);
assert.equal(syncCountdownTotal, 3, 'Sync countdown reduction must count the reduction amount rather than its activation chance.');
const guaranteedSyncCountdownTotal = syncCountdownText
  .match(/[^.!?]+[.!?]?/g)
  .filter(Boolean)
  .filter((sentence) => !/\bchance\b/i.test(sentence))
  .flatMap((sentence) => [...sentence.matchAll(/reduc(?:es|ing)\b[^.!?]*?\b(?:sync move countdown|sync countdown)\s+by\s+(one|two|three|four|five|six|seven|eight|nine|\d+)/gi)])
  .reduce((total, match) => total + ({ one: 1, two: 2, three: 3 }[match[1].toLowerCase()] || Number(match[1]) || 0), 0);
assert.equal(guaranteedSyncCountdownTotal, 2, 'Chance-based sync countdown reductions must not contribute to the total.');
const idealPartyText = 'Reduces the user’s sync move countdown by one the first time it enters a battle. When used in a co-op battle, reduces the user’s sync move countdown by one instead. Each additional allied pair increases the reduction by one, and the maximum reduction is three.';
const idealPartyMaximum = idealPartyText.match(/maximum reduction is\s+(one|two|three|\d+)/i)?.[1];
assert.equal(({ one: 1, two: 2, three: 3 }[idealPartyMaximum] || Number(idealPartyMaximum)), 3, 'Ideal-party countdown totals must use the stated maximum.');
assert.match(
  pickerSource,
  /DEFAULT_FILTER_SECTION_ORDER = \[\s*'rarity', 'type', 'role', 'exRole', 'moveType',\s*'skill-statUp', 'skill-status', 'skill-weather', 'weakness', 'roleCombination',\s*'skill-masterPassive', 'superawakening', 'acquisition', 'region', 'trainerGroup', 'fashion', 'other',/,
  'The default filter order must place skill categories alongside their related pair filters.',
);
assert.match(
  pickerSource,
  /panel\.append\(\s*raritySection,\s*typeSection,\s*roleSection,\s*exRoleSection,\s*moveTypeSection,\s*\.\.\.skillCategorySections,/,
  'Skill category accordions must participate in the same sortable filter list.',
);
assert.match(
  pickerSource,
  /draggedSectionTop = draggedSection\?\.getBoundingClientRect\(\)\.top \?\? null[\s\S]{0,700}preserveDraggedSectionPosition\(\);/,
  'Collapsing filter groups during drag must preserve the source section’s viewport position.',
);
assert.match(
  pickerSource,
  /orderedFilterSections\(panel\)\.forEach\([\s\S]{0,180}preserveDraggedSectionPosition\(\);[\s\S]{0,180}draggedSectionTop = null/,
  'Restoring accordions after drag must preserve the source section’s viewport position.',
);
assert.match(pickerSource, /summary\.draggable = true/, 'A filter title must be draggable without requiring its handle.');
assert.match(
  pickerSource,
  /event\.target\.closest\('summary\.be-accordion-trigger'\)/,
  'Dragging a filter title must enter the section-ordering flow.',
);
assert.match(
  pickerSource,
  /accordionSection\('region', text\(\)\.region, regionRow, \{[\s\S]{0,80}defaultOpen: true/,
  'Region filters must be expanded by default.',
);
assert.match(pickerSource, /accordionSection\('weakness'/, 'Weakness filters must be collapsible.');
assert.match(pickerSource, /accordionSection\('superawakening'/, 'Superawakening filters must be collapsible.');
assert.match(
  pickerSource,
  /acquisitionGroups\.append\(scoutCluster, otherAcquisitionCluster\)/,
  'Acquisition must render Scout and its child types as a grouped parent-child cluster.',
);
assert.match(pickerSource, /EXCLUSIVITY_OPTIONS\.forEach\(\(option\) => scoutCluster\.append/, 'Scout types must render beside their Scout parent.');
assert.match(
  pickerSource,
  /group: 'exclusivity',[\s\S]{0,80}detail: true/,
  'Scout type children must use the detail-button treatment.',
);
assert.doesNotMatch(
  pickerSource,
  /const exclusivitySection = accordionSection/,
  'Scout type must not render as a separate accordion.',
);
assert.match(
  pickerSource,
  /active: acquisitionActive/,
  'Stored Scout-type selections must open the merged Acquisition accordion.',
);
assert.match(
  pickerSource,
  /queuePairRender\(FILTER_RENDER_DELAY_MS\)/,
  'Three-state filters must debounce expensive result rendering.',
);
assert.match(
  pickerSource,
  /parentValues\[0\] === 'status'/,
  'Status effects must render one parent category per row.',
);
assert.match(pickerSource, /parentValues\[0\] === 'weather'/, 'Field effects must render one parent category per row.');
assert.match(pickerSource, /parentValues\[0\] === 'statUp'/, 'Stat changes must render one parent category per row.');
const configSource = await readFile(path.join(projectRoot, 'src/config.js'), 'utf8');
const i18nSource = await readFile(path.join(projectRoot, 'src/i18n.js'), 'utf8');
const configRuntime = {};
new vm.Script(`
  const STATUS_CONDITION_DEFENSE_ICON_SRC = '';
  const NO_STAT_INCREASES_ICON_SRC = '';
  ${configSource}
  globalThis.skillFilterCategoriesForCheck = SKILL_FILTER_CATEGORIES;
`).runInNewContext(configRuntime);
assert.ok(configRuntime.skillFilterCategoriesForCheck.length > 0, 'Skill filter configuration must initialize without throwing.');
assert.equal(
  configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === 'statUp')?.labels?.ja,
  '能力↑',
  'Direct parent labels such as statUp must not be treated as derived detail labels.',
);
for (const value of ['statReductionImmunity', 'allStatReductionImmunity']) {
  assert.equal(
    configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === value)?.tooltipNotes?.zh,
    '也包含将能力下降转为等量提升的效果。',
    `${value} must disclose the stat-reversal inclusion rule in its tooltip.`,
  );
}
for (const value of [
  'attackReductionImmunity', 'spAttackReductionImmunity', 'defenseReductionImmunity',
  'spDefenseReductionImmunity', 'speedReductionImmunity', 'accuracyReductionImmunity',
  'evasionReductionImmunity',
]) {
  assert.equal(
    configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === value)?.tooltipNotes?.zh,
    '也包含将任意能力下降转为等量提升的全能力效果。',
    `${value} must disclose the inherited all-stat reversal effect.`,
  );
}
assert.equal(
  configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === 'sureHitNext')?.tooltipNotes?.zh,
  '包含赋予必中状态、招式自身必定命中，以及无条件或特定条件下招式必定命中的效果。',
  'Guaranteed Hit must disclose every included hit-guarantee mechanism in its tooltip.',
);
assert.equal(
  configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === 'opponentStatIncreaseRemoval')?.tooltipNotes?.ja,
  '相手のあがった能力をもとに戻す・反転する・奪う効果を含みます。',
  'Opponent Stat Increase Removal must explain its included mechanisms.',
);
assert.equal(
  configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === 'opponentStatIncreaseRemoval')?.suppressStatDirection,
  true,
  'Opponent Stat Increase Removal must suppress the inherited stat-direction arrow.',
);
for (const [value, japaneseTooltip] of [
  ['circlePhysical', '物理サークル'],
  ['circleSpecial', '特殊サークル'],
  ['circleDefensive', '防御サークル'],
]) {
  assert.equal(
    configRuntime.skillFilterCategoriesForCheck.find((category) => category.value === value)?.tooltipLabels?.ja,
    japaneseTooltip,
    `${value} must identify its full Circle type in the tooltip.`,
  );
}
assert.match(configSource, /FILTER_RENDER_DELAY_MS = 500/, 'Filter rendering must wait through a normal double-click window.');
assert.match(configSource, /\['exFairyZone', 'zoneEx'/, 'EX Zone child filters must be declared.');
assert.match(configSource, /value: 'circle', group: 'field',\s*\n\s*labels:/, 'Circle parent filter must remain text-only.');
for (const circleIcon of ['icon_stat_atk', 'icon_stat_spa', 'icon_stat_hp']) {
  assert.match(configSource, new RegExp(`${circleIcon}\\.png`), `${circleIcon} must be used by a Circle child filter.`);
}
for (const circleFilter of ['circlePhysical', 'circleSpecial', 'circleDefensive']) {
  assert.match(
    configSource,
    new RegExp(`${circleFilter}: \\{[^}]*iconOnly: false`),
    `${circleFilter} must show its text label beside the icon.`,
  );
}
for (const damageFieldIcon of ['Fire', 'Poison', 'Rock', 'Dark', 'Steel']) {
  assert.match(
    configSource,
    new RegExp(`${damageFieldIcon}_Damage_Field_icon_Masters\\.png`),
    `${damageFieldIcon} Damage Field must use its dedicated game icon.`,
  );
}
for (const fieldEffect of [
  'physicalDamageReduction', 'specialDamageReduction', 'criticalHitDefense',
  'statusConditionDefense', 'statusMoveDefense', 'statReductionDefense',
  'moveGaugeAcceleration', 'fireDamageField',
  'poisonDamageField', 'rockDamageField', 'darkDamageField', 'steelDamageField',
  'noStatIncreases',
]) {
  assert.match(configSource, new RegExp(`\\['${fieldEffect}',`), `${fieldEffect} field-effect filter must be declared.`);
}
assert.match(configSource, /iconOnly: icon\.iconOnly !== false, exVariant:/, 'Concrete field-effect children must use icons while allowing labeled exceptions.');
for (const iconCode of ['FILD_001', 'FILD_002', 'FILD_004', 'FILD_008', 'FILD_016', 'FILD_032']) {
  assert.match(configSource, new RegExp(`${iconCode}\\.png`), `${iconCode} game field-effect icon must be used.`);
}
assert.match(configSource, /statusConditionDefense: \{ iconSrc: STATUS_CONDITION_DEFENSE_ICON_SRC \}/, 'Status Condition Defense must use the embedded user-provided icon.');
assert.match(configSource, /statusMoveDefense: \{ iconSrc: '[^']*\/FILD_032\.png' \}/, 'Status Move Defense must use FILD_032.');
assert.match(configSource, /statReductionDefense: \{ iconSrc: '[^']*\/FILD_016\.png' \}/, 'Stat Reduction Defense must use FILD_016.');
assert.match(configSource, /noStatIncreases: \{ iconSrc: NO_STAT_INCREASES_ICON_SRC \}/, 'No Stat Increases must use the embedded project icon.');
assert.match(committedOutput, /NO_STAT_INCREASES_ICON_SRC = "data:image\/png;base64,iVBORw0KGgo/, 'The user-provided No Stat Increases PNG must be embedded during the build.');
assert.match(committedOutput, /data:image\/png;base64,iVBORw0KGgo/, 'The Status Condition Defense PNG must be embedded during the build.');
assert.match(
  pickerSource,
  /category\.value !== 'masterPassive'/,
  'Master Passive must not render a redundant All filter button.',
);
assert.match(configSource, /masterPhysical'[\s\S]{0,100}iconSrcs: \[MASTER_PASSIVE_ICON_URLS\.physical\]/, 'Physical Master Passive must use its category icon.');
assert.match(configSource, /masterSpecial'[\s\S]{0,100}iconSrcs: \[MASTER_PASSIVE_ICON_URLS\.special\]/, 'Special Master Passive must use its category icon.');
assert.match(configSource, /masterGeneral'[\s\S]{0,140}iconSrcs: \[MASTER_PASSIVE_ICON_URLS\.physical, MASTER_PASSIVE_ICON_URLS\.special\]/, 'General Master Passive must use both category icons.');
assert.match(configSource, /MASTER_PASSIVE_ICON_URLS = \{[\s\S]{0,180}physical: '[^']*\/STAT_002R\.png',[\s\S]{0,100}special: '[^']*\/STAT_008R\.png'/, 'Master Passive filters must reuse the yellow stat-increase icons.');
assert.doesNotMatch(
  configSource,
  /value === 'master(?:Physical|Special|General)'[\s\S]{0,180}iconOnly/,
  'Master Passive child filters must keep their text labels visible.',
);
assert.match(pickerSource, /category\.iconSrcs\.forEach/, 'Skill category buttons must render multiple icons when configured.');
assert.match(
  pickerSource,
  /icon\.referrerPolicy = 'no-referrer';\s*\n\s*icon\.src = category\.iconSrc/,
  'Remote skill-category icons must suppress the Brybry referrer before loading.',
);
assert.doesNotMatch(pickerSource, /battleTitle/, 'The redundant Battle Features heading must not render.');
assert.doesNotMatch(pickerSource, /clickTo(?:Include|Exclude|Clear)/, 'Filter tooltips must not contain click instructions.');
assert.match(pickerSource, /function renderActiveFilterTags\(\)/, 'Active filters must render as removable header tags.');
assert.match(pickerSource, /function pairSortMetadata\(pair, locale\)/, 'Icon-view pair tooltips must describe the active sort value.');
for (const criterion of ['updated', 'release', 'sync-dex', 'pokemon-dex']) {
  assert.match(pickerSource, new RegExp(`sortCriterion === '${criterion}'`), `Pair tooltip metadata must support the ${criterion} sort.`);
}
assert.match(pickerSource, /if \(sortMetadataText\) \{/, 'Pair tooltips must omit redundant sort metadata when no extra sort value is needed.');
assert.match(pickerSource, /new Intl\.DateTimeFormat\(locale/, 'Pair tooltip dates must follow the active UI locale.');
assert.match(pickerSource, /row\.querySelector\('\.be-pair-sort-meta'\)/, 'Icon-view tooltips must read the current sort metadata instead of visible type and role text.');
assert.match(pickerSource, /sortMetadata\.hidden = true/, 'Sort metadata must not replace type and role in list view.');
assert.doesNotMatch(
  pickerSource,
  /dataset\.beView !== 'icons'/,
  'Pair tooltips must show identical content in list and icon views.',
);
assert.match(pickerSource, /tag\.addEventListener\('click', \(\) => removeActiveFilter\(entry\)\)/, 'Header tags must clear one filter.');
assert.match(pickerSource, /button\.removeAttribute\('title'\)/, 'Filter buttons must suppress the duplicate native browser tooltip.');
assert.doesNotMatch(pickerSource, /button\.title = tooltip/, 'Filter buttons must rely on the custom tooltip only.');
assert.match(
  pickerSource,
  /button\.matches\('\.be-chip--icon-only, \.be-skill-category-chip--icon-only, \.be-skill-category-chip--compact-label, \.be-skill-category-chip--has-note'\)/,
  'Icon-only, compact-label, and explanatory filter buttons should receive custom tooltips.',
);
assert.match(pickerSource, /category\.tooltipNotes\?\.\[locale\]/, 'Filter tooltip notes must follow the active UI language.');
assert.match(pickerSource, /category\.tooltipLabels\?\.\[locale\]/, 'Filter tooltip label overrides must follow the active UI language.');
assert.match(pickerSource, /!category\.suppressStatDirection && \(category\.detailOf === 'statUp' \|\| category\.detailOf === 'statDown'\)/, 'Directionless stat children must not receive a direction arrow.');
assert.match(pickerSource, /category\.value === 'circle'\) categoryRow\.append\(createCircleRegionAnchor\(locale\)\)/, 'Circle filters must link to the Region section.');
assert.match(pickerSource, /details\.be-filter-section\[data-be-group="region"\]/, 'The Circle region anchor must target the Region accordion.');
assert.match(pickerSource, /regionSection\.open = true/, 'The Circle region anchor must expand the Region accordion.');
assert.match(pickerSource, /regionSection\.scrollIntoView/, 'The Circle region anchor must scroll the Region accordion into view.');
assert.match(configSource, /ja: \{ label: '→ 地方', tooltip: '地方でサークルを絞り込む' \}/, 'The Circle region anchor must have localized Japanese copy.');
assert.match(pickerSource, /else delete button\.dataset\.beTooltip/, 'Fully labeled filter buttons must not retain redundant tooltips.');
for (const immunityParent of ['statusImmunity', 'statReductionImmunity', 'interferenceImmunity', 'criticalHitImmunity']) {
  assert.match(configSource, new RegExp(`value: '${immunityParent}', group: 'utility'`), `${immunityParent} must remain a top-level capability filter.`);
}
for (const [detailMap, parent] of [
  ['STATUS_IMMUNITY_DETAIL_PATTERNS', 'statusImmunity'],
  ['INTERFERENCE_IMMUNITY_DETAIL_PATTERNS', 'interferenceImmunity'],
  ['STAT_REDUCTION_IMMUNITY_DETAIL_PATTERNS', 'statReductionImmunity'],
]) {
  assert.match(configSource, new RegExp(`Object\\.entries\\(${detailMap}\\)[\\s\\S]{0,100}\\[value, '${parent}', patterns\\]`), `${parent} must render its individual immunity children.`);
  assert.match(configSource, new RegExp(`value: '${parent}'[\\s\\S]{0,180}Object\\.values\\(${detailMap}\\)\\.flat\\(\\)`), `${parent} must match every individual immunity child.`);
}
assert.match(
  configSource,
  /allStatReductionImmunity: IMMUNITY_FILTER_PATTERNS\.statReductionImmunity/,
  'All Stat Reduction Immunity must remain an exact child of Stat Reduction Immunity.',
);
assert.match(
  configSource,
  /\['stats would be lowered', 'same amount instead'\]/,
  'Stat-reduction reversal must count as Stat Reduction Immunity.',
);
assert.match(configSource, /allStatusImmunity: IMMUNITY_FILTER_PATTERNS\.statusImmunity/, 'All Status Immunity must remain an exact child of Status Immunity.');
assert.match(configSource, /allInterferenceImmunity: IMMUNITY_FILTER_PATTERNS\.interferenceImmunity/, 'All Interference Immunity must remain an exact child of Interference Immunity.');
assert.match(configSource, /ja: '全↓無効'/, 'All Stat Reduction Immunity must use an arrow in its Japanese label.');
assert.match(configSource, /ja: '全状態異常無効'/, 'All Status Immunity must have a distinct Japanese child label.');
assert.match(configSource, /ja: '全妨害無効'/, 'All Interference Immunity must have a distinct Japanese child label.');
assert.match(configSource, /const IMMUNITY_DETAIL_ICON_KEYS = \{/, 'Individual immunity filters must map their attribute to an icon.');
assert.match(configSource, /immunitySymbol: \{ en: '🚫',[^}]*zh: '🚫' \}/, 'The immunity symbol must remain consistent in every locale.');
assert.match(configSource, /ja: '異常付与'/, 'The Japanese status-infliction parent label must remain compact.');
assert.match(configSource, /ja: '妨害付与'/, 'The Japanese interference-infliction parent label must remain compact.');
assert.match(configSource, /ja: '異常無効'/, 'The Japanese status-immunity parent label must remain compact.');
assert.match(configSource, /compactLabels: skillFilterLabels\('immunitySymbol'\)/, 'Individual immunity filters must use the compact immunity symbol.');
assert.match(pickerSource, /button\.setAttribute\('aria-label', categoryLabel\)/, 'Compact filter buttons must retain their full accessible label.');
assert.match(configSource, /const REBUFF_DETAIL_CONFIG = Object\.fromEntries/, 'Type Rebuff filters must declare their individual icon configuration.');
assert.match(configSource, /Special:Redirect\/file\/\$\{iconFile \|\| `\$\{type\[0\]\.toUpperCase\(\)\}.*_Rebuff_down_icon_Masters\.png`\}/, 'Type Rebuff filters must use the Bulbagarden battle icons.');
assert.match(configSource, /Object\.entries\(REBUFF_DETAIL_CONFIG\).*\[value, 'rebuff'/, 'Every Type Rebuff icon must render as a child filter.');
assert.match(configSource, /rebuffDetailPatterns\('lowers', detail\)/, 'Type Rebuff child filters must require an explicit decrease.');
assert.match(configSource, /\['stellarRebuffDown', 'stellar', 'stellarType', 'StellarIC_Masters\.png'\]/, 'Stellar Type Rebuff must use the available Stellar battle icon.');
assert.match(configSource, /rebuffDirection: iconFile \? '↓' : ''/, 'A fallback Type Rebuff Down icon must receive an explicit down arrow.');
assert.match(configSource, /const REBUFF_UP_DETAIL_CONFIG = Object\.fromEntries/, 'Type Rebuff Up filters must derive all supported type children.');
assert.match(configSource, /value\.replace\(\/Down\$\/, 'Up'\)/, 'Every Type Rebuff Down child must have a corresponding Type Rebuff Up child.');
assert.match(configSource, /rebuffDetailPatterns\('raises', detail\)/, 'Type Rebuff Up child filters must require an explicit increase.');
assert.match(configSource, /\[direction, 'following type rebuffs', detail\.type\]/, 'Type Rebuff filters must support multi-type list descriptions.');
assert.match(pickerSource, /direction\.textContent = category\.rebuffDirection/, 'Type Rebuff Up icons must render their direction marker.');
assert.match(pickerSource, /expandedDirectionLabel\(categoryLabel, locale\)/, 'Directional filter tooltips must spell out their direction instead of using arrows.');
assert.match(pickerSource, /category\.rebuffDirection\) button\.classList\.add\('be-skill-category-chip--directional-icon'\)/, 'Type Rebuff Up buttons must use content-aware directional sizing.');
for (const increaseIcon of ['002', '004', '008', '016', '032', '064', '128', '256']) {
  assert.match(configSource, new RegExp(`STAT_${increaseIcon}R\\.png`), `Stat increase icon STAT_${increaseIcon}R must remain configured.`);
}
assert.match(configSource, /value\.endsWith\('Up'\) \? STAT_INCREASE_ICON_URLS : STAT_DECREASE_ICON_URLS/, 'Stat increases must use yellow increase icons while decreases use blue icons.');
assert.match(configSource, /attributeDirection: STAT_DECREASE_ICON_URLS\[iconKey\] \? '↓' : ''/, 'Stat reduction immunity icons must display a down arrow.');
assert.match(configSource, /labels: skillFilterLabels\(value\)/, 'Every skill detail filter must read labels from the unified translation table.');
assert.match(
  configSource,
  /const directLabels = SKILL_FILTER_TRANSLATIONS\[value\];\s*\n\s*if \(directLabels\) return directLabels;/,
  'Direct parent-filter translations must resolve before derived Up, Down, or EX detail labels.',
);
assert.match(
  configSource,
  /\.map\(\(\[value, detailOf, patterns, masterPassiveType\]\)/,
  'Skill detail definitions must only contain behavior data, not embedded translations.',
);
const detailTranslationBlock = configSource.match(/const SKILL_FILTER_TRANSLATIONS = \{([\s\S]*?)\n\};/)?.[1] || '';
const detailTranslationEntries = [...detailTranslationBlock.matchAll(/^\s{2}\w+: \{ ([^}]+) \},$/gm)];
assert.ok(detailTranslationEntries.length > 0, 'The unified skill-detail translation table must not be empty.');
for (const [, labels] of detailTranslationEntries) {
  for (const locale of ['en', 'fr', 'de', 'es', 'it', 'ja', 'ko', 'zh']) {
    assert.match(labels, new RegExp(`(?:^|, )${locale}:`), `Every skill-detail translation must include ${locale}.`);
  }
}
for (const parentFilter of ['weather', 'terrain', 'zone', 'circle', 'alliedField', 'opponentField', 'statUp', 'statDown', 'status', 'interference', 'sureHitNext', 'statusImmunity', 'statReductionImmunity', 'interferenceImmunity', 'criticalHitImmunity', 'rebuffUp', 'rebuff', 'masterPassive']) {
  assert.match(configSource, new RegExp(`labels: skillFilterLabels\\('${parentFilter}'\\)`), `${parentFilter} must use the unified filter translation table.`);
}
for (const localizedOptions of ['ROLE_FAMILIES', 'REGION_OPTIONS', 'ACQUISITION_OPTIONS', 'EXCLUSIVITY_OPTIONS']) {
  assert.match(i18nSource, new RegExp(`const ${localizedOptions} = \\[[\\s\\S]*?labels: \\{ en:`), `${localizedOptions} must keep translations under labels.`);
}
assert.match(pickerSource, /family\.labels\[locale\]/, 'Role-family filters must read the unified labels shape.');
assert.match(pickerSource, /region\.labels\[locale\]/, 'Region filters must read the unified labels shape.');
assert.match(pickerSource, /option\.labels\[locale\]/, 'Acquisition filters must read the unified labels shape.');
assert.match(
  pickerSource,
  /key: 'skillConditions',[\s\S]{0,80}parentValues: \['status', 'interference', 'sureHitNext', 'statusImmunity', 'interferenceImmunity', 'criticalHitImmunity'\]/,
  'Status and interference immunity filters must remain grouped under Status effects.',
);
assert.match(
  pickerSource,
  /key: 'skillStatChanges',[\s\S]{0,80}parentValues: \['statUp', 'statDown', 'statReductionImmunity', 'rebuffUp', 'rebuff'\]/,
  'Stat Reduction Immunity must remain grouped under Stat changes.',
);
assert.match(pickerSource, /directionButton\.dataset\.beTooltip = label/, 'Sort direction control must use the custom tooltip.');
assert.match(pickerSource, /button\.dataset\.beTooltip = label;\s*\n\s*button\.removeAttribute\('title'\)/, 'View controls must use custom tooltips without native title hints.');
assert.match(pickerSource, /bindFilterTooltips\(toolbar\)/, 'The left results toolbar must bind custom tooltip interactions.');
assert.match(pickerSource, /document\.createElement\('form'\)/, 'The filter controls must use a semantic form container.');
assert.match(pickerSource, /be-accordion-content/, 'Every accordion item must wrap its content consistently.');
for (const group of ['region', 'trainerGroup', 'fashion', 'other']) {
  assert.match(
    pickerSource,
    new RegExp(`iconSrc: FILTER_SECTION_ICON_URLS\\.${group}`),
    `${group} accordion must use its configured heading icon.`,
  );
}
assert.match(pickerSource, /be-accordion-heading-icon/, 'Accordion headings must render configured icons.');
for (const group of ['type', 'role', 'exRole', 'rarity']) {
  assert.match(pickerSource, new RegExp(`accordionSection\\('${group}'`), `${group} must use the shared accordion component.`);
}
for (const group of ['weather', 'statUp', 'status', 'masterPassive']) {
  assert.match(pickerSource, new RegExp(`skill-\\$\\{parentValues\\[0\\]\\}`), `${group} categories must use the shared accordion component.`);
}
const storageSource = await readFile(path.join(projectRoot, 'src/storage.js'), 'utf8');
assert.match(storageSource, /openFilterAccordions: \[\.\.\.openFilterAccordions\]/, 'Open accordion preferences must persist.');
assert.match(storageSource, /closedFilterAccordions: \[\.\.\.closedFilterAccordions\]/, 'Closed accordion preferences must persist.');
const stylesSource = await readFile(path.join(projectRoot, 'src/styles.css'), 'utf8');
assert.match(stylesSource, /\.pair-images--fallback[\s\S]{0,240}position:\s*relative/, 'Composite pair fallbacks must share one thumbnail frame.');
assert.match(stylesSource, /#openPairSearchBtn #fabPairIcons\.be-fab-pair-fallback/, 'The floating picker action must style its composite fallback.');
assert.match(stylesSource, /#openPairSearchBtn #fabPairIcons\.be-fab-pair-fallback[\s\S]{0,160}border-radius:\s*50%/, 'The floating fallback must use an intentional circular frame inside the pill action.');
assert.match(stylesSource, /\.be-pair-avatar--fallback-trainer[\s\S]{0,120}object-fit:\s*cover/, 'Trainer fallback art must use the available thumbnail height instead of rendering undersized.');
assert.match(stylesSource, /\.be-pair-avatar--fallback-pokemon[\s\S]{0,100}right:\s*0/, 'Pokemon fallback art must remain visible beside the trainer.');
assert.match(stylesSource, /\.be-filter-anchor/, 'The Circle region anchor must have dedicated styling.');
assert.match(stylesSource, /be-filter-jump-highlight/, 'The Region jump target must receive visible feedback.');
const spoilerProtectionSource = await readFile(path.join(projectRoot, 'src/spoiler-protection.js'), 'utf8');
assert.match(configSource, /PROJECT_GITHUB_URL = 'https:\/\/github\.com\/charlie5188\/brybry-pokemas-enhancer'/, 'Project GitHub URL must remain configured centrally.');
assert.match(spoilerProtectionSource, /contributeLink\.href = PROJECT_GITHUB_URL/, 'Settings popover must link to the project GitHub repository.');
assert.match(spoilerProtectionSource, /contributeLink\.rel = 'noopener noreferrer'/, 'External GitHub link must isolate the opener.');
assert.match(spoilerProtectionSource, /versionValue\.textContent = `v\$\{ENHANCER_VERSION\}`/, 'Settings popover must show the userscript version.');
assert.match(stylesSource, /\.be-settings-item\s*\{/, 'Settings popover items must share the standard item styling.');
assert.match(stylesSource, /\.be-chip--detail\s*\{/, 'Generic child filter buttons must have a distinct detail style.');
assert.doesNotMatch(
  stylesSource,
  /\.be-skill-battle-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2/s,
  'Battle feature groups must remain a single-column layout.',
);
assert.doesNotMatch(stylesSource, /border-style:\s*dashed/, 'Interactive filter buttons must use consistent solid borders.');
assert.match(stylesSource, /summary\.be-accordion-trigger:focus-visible/, 'Accordion triggers must expose a keyboard focus state.');
assert.match(stylesSource, /\.be-accordion-chevron/, 'Accordion triggers must use a consistent chevron affordance.');
assert.match(stylesSource, /\.be-accordion-heading-icon/, 'Accordion heading icons must have dedicated sizing.');
assert.match(stylesSource, /\.be-active-filter-tag/, 'Active filter tags must have dedicated styling.');
assert.match(
  stylesSource,
  /\.be-skill-category-chip--directional-icon\s*\{[^}]*min-width:\s*44px;[^}]*padding:\s*4px 6px;[^}]*width:\s*auto;/s,
  'Directional icon buttons must hug their icon and arrow with sufficient padding.',
);
assert.match(stylesSource, /\.be-stat-direction\s*\{[^}]*font:\s*700 15px\/1/s, 'Direction arrows must use one consistent visual weight.');
assert.match(stylesSource, /\.be-skill-category-chip--compact-label \.be-skill-category-label\s*\{[^}]*font-size:\s*16px/s, 'Compact immunity emoji must remain legible.');
assert.match(
  stylesSource,
  /\.be-filter-sidebar > \.be-picker-tools\s*\{[^}]*position:\s*sticky/s,
  'The filter reset and result count toolbar must remain sticky on desktop.',
);
const attackUpPatterns = [['raises', 'attack', 'stat rank']];
assert.equal(parserContext.matchDocumentsForCheck(['Raises the user’s Attack by six stat ranks.'], attackUpPatterns), true);
assert.equal(parserContext.matchDocumentsForCheck([
  'Raises the chance of additional effects.',
  'The user’s Attack is protected from stat rank reduction.',
], attackUpPatterns), false, 'Category terms from separate skills must not be combined.');
assert.equal(
  parserContext.matchDocumentsForCheck(['Raises the user’s Sp. Atk by six stat ranks.'], [['raises', 'sp. atk', 'stat rank']]),
  true,
  'Sentence segmentation must preserve abbreviated stat names.',
);
const opponentStatIncreaseRemovalPatterns = [
  ['returns', 'target', 'raised stats', 'to normal'],
  ['returns', 'raised stats', 'opposing sync pairs', 'to normal'],
];
for (const [move, description] of [
  ['Haze', 'Returns the target’s raised stats to normal.'],
  ['Snatch', 'Returns the target’s raised stats to normal, then raises the user’s same stats by the same amount.'],
  ['Topsy-Turvy', 'Returns the target’s raised stats to normal (except critical-hit rate), then lowers the target’s same stats by the same amount.'],
  ['all-opponent Haze', 'Returns the raised stats of all opposing sync pairs to normal.'],
]) {
  assert.equal(
    parserContext.matchDocumentsForCheck([description], opponentStatIncreaseRemovalPatterns),
    true,
    `${move} must match Opponent Stat Increase Removal.`,
  );
}
const sureHitNextPatterns = [['sure hit next effect'], ['never miss']];
assert.equal(
  parserContext.matchDocumentsForCheck(['Applies the Sure Hit Next effect to all allied sync pairs.'], sureHitNextPatterns),
  true,
  'Sure Hit Next providers must match the sure-hit filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Moves never miss.'], sureHitNextPatterns),
  true,
  'Innately accurate moves must match the sure-hit filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Never misses during a hailstorm.'], sureHitNextPatterns),
  true,
  'Conditional never-miss effects must match the sure-hit filter.',
);
const fieldDetailPatternChecks = [
  ['sunny weather', [['makes the weather sunny']], 'Makes the weather sunny.'],
  ['rainy weather', [['makes the weather rainy']], 'Makes the weather rainy.'],
  ['sandstorm', [['causes a sandstorm']], 'Causes a sandstorm.'],
  ['hailstorm', [['causes a hailstorm']], 'Causes a hailstorm.'],
  ['Electric Terrain', [['terrain into electric terrain']], 'Turns the field of play’s terrain into Electric Terrain.'],
  ['Fairy Zone', [['zone into a fairy zone']], 'Turns the field of play’s zone into a Fairy Zone.'],
  ['Physical Damage Reduction', [['physical damage reduction effect']], 'Applies the Physical Damage Reduction effect to the allied field of play.'],
  ['Special Damage Reduction', [['special damage reduction effect']], 'Applies the Special Damage Reduction effect to the allied field of play.'],
  ['Critical-Hit Defense', [['critical-hit defense effect']], 'Applies the Critical-Hit Defense effect to the allied field of play.'],
  ['Status Condition Defense', [['status condition defense effect']], 'Applies the Status Condition Defense effect to the allied field of play.'],
  ['Status Move Defense', [['status move defense effect']], 'Applies the Status Move Defense effect to the allied field of play.'],
  ['Stat Reduction Defense', [['stat reduction defense effect']], 'Applies the Stat Reduction Defense effect to the allied field of play.'],
  ['Move Gauge Acceleration', [['move gauge acceleration effect']], 'Applies the Move Gauge Acceleration effect to the allied field of play.'],
  ['Fire Damage Field', [['fire damage field']], 'Applies the Fire Damage Field to the opponents’ field of play.'],
  ['No Stat Increases', [['no stat increases effect']], 'Applies the No Stat Increases effect to the opponents’ field of play.'],
];
for (const [name, patterns, document] of fieldDetailPatternChecks) {
  assert.equal(parserContext.matchDocumentsForCheck([document], patterns), true, `${name}: concrete field effect must match.`);
}
const immunityPatternChecks = [
  ['Status Immunity', [['prevents', 'getting', 'status condition']], 'Prevents the user from getting a status condition.'],
  ['Stat Reduction Immunity', [['prevents', 'stats', 'being lowered']], 'Prevents the user’s stats from being lowered.'],
  ['Stat Reduction Reversal (Sygna Suit Steven & Deoxys)', [['stats would be lowered', 'same amount instead']], 'When the user’s stats would be lowered, raises the user’s stats by the same amount instead.'],
  ['Stat Reduction Reversal with an additional effect (Arc Suit Steven & Metagross)', [['stats would be lowered', 'same amount instead']], 'When the user’s stats would be lowered, raises its stats by the same amount instead and increases its Physical Moves ↑ Next effect by one rank.'],
  ['Interference Immunity', [['prevents', 'flinching', 'becoming confused', 'trapped']], 'Prevents the user from flinching, becoming confused, or becoming trapped.'],
  ['Critical-Hit Immunity', [['protects', 'against critical hits']], 'Protects the user against critical hits.'],
];
for (const [name, patterns, document] of immunityPatternChecks) {
  assert.equal(parserContext.matchDocumentsForCheck([document], patterns), true, `${name}: explicit immunity must match.`);
}
const fireRebuffDownPatterns = [['lowers', 'fire type rebuff']];
assert.equal(
  parserContext.matchDocumentsForCheck(['Lowers the target’s Fire Type Rebuff by one rank.'], fireRebuffDownPatterns),
  true,
  'A Fire Type Rebuff decrease must match the Fire Rebuff Down filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Raises the Fire Type Rebuff of all allied sync pairs by one rank.'], fireRebuffDownPatterns),
  false,
  'An allied Fire Type Rebuff increase must not match the Fire Rebuff Down filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Lowers the target’s Stellar Type Rebuff by three ranks.'], [['lowers', 'stellar type rebuff']]),
  true,
  'A Stellar Type Rebuff decrease must match the Stellar Rebuff Down filter.',
);
const fireRebuffUpPatterns = [['raises', 'fire type rebuff']];
assert.equal(
  parserContext.matchDocumentsForCheck(['Raises the Fire Type Rebuff of all allied sync pairs by one rank.'], fireRebuffUpPatterns),
  true,
  'An allied Fire Type Rebuff increase must match the Fire Rebuff Up filter.',
);
const chaseMultiRebuffDocument = 'Lowers all of the following Type Rebuffs of all opposing sync pairs by one rank: Normal, Fire, Water, Electric, Grass, Ice, Psychic, Dark, Fairy.';
assert.equal(
  parserContext.matchDocumentsForCheck([chaseMultiRebuffDocument], [['lowers', 'following type rebuffs', 'fire']]),
  true,
  'A listed type in a multi-Type Rebuff decrease must match its child filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck([chaseMultiRebuffDocument], [['lowers', 'following type rebuffs', 'fighting']]),
  false,
  'An unlisted type in a multi-Type Rebuff decrease must not match its child filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Lowers the target’s Fire Type Rebuff by one rank.'], fireRebuffUpPatterns),
  false,
  'A Fire Type Rebuff decrease must not match the Fire Rebuff Up filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Makes the weather EX sunny.'], [['makes the weather sunny']]),
  false,
  'Ordinary sunny weather must not match EX sunny weather.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Makes the weather EX sunny.'], [['ex sunny']]),
  true,
  'EX sunny weather must match its concrete EX child filter.',
);
assert.equal(
  parserContext.matchDocumentsForCheck(['Makes the weather sunny.'], [['ex sunny']]),
  false,
  'Ordinary sunny weather must not match the EX sunny child filter.',
);
const exZonePatterns = [
  ['ex normal zone'], ['ex ice zone'], ['ex fighting zone'], ['ex poison zone'],
  ['ex ground zone'], ['ex flying zone'], ['ex bug zone'], ['ex rock zone'],
  ['ex ghost zone'], ['ex dragon zone'], ['ex dark zone'], ['ex steel zone'], ['ex fairy zone'],
];
assert.equal(
  parserContext.matchDocumentsForCheck(['Turns the field of play’s zone into an EX Ice Zone.'], exZonePatterns),
  true,
  'A concrete EX Zone must match the EX Zone category.',
);
assert.equal(
  parserContext.matchDocumentsForCheck([
    'Turns the field of play’s zone into an Ice Zone. The user has an EX Role.',
  ], exZonePatterns),
  false,
  'An ordinary Zone must not match EX Zone because of unrelated EX text.',
);
assert.equal(parserContext.masterPassiveKindForCheck('28012501', 'Pasio Flagbearer'), 'general', 'Sygna Suit Lear must match Master Passive.');
assert.equal(parserContext.masterPassiveKindForCheck('28010201', 'Hoenn Pride'), 'physical');
assert.equal(parserContext.masterPassiveKindForCheck('28010301', 'Hoenn Spirit'), 'special');
assert.equal(parserContext.masterPassiveKindForCheck('28040101', 'Galar’s Shining Ace'), 'general', 'New named Master Passives remain supported.');
assert.equal(parserContext.masterPassiveKindForCheck('18021001', 'Sand Fortress'), '', 'Acerola must not match Master Passive.');
assert.equal(parserContext.masterPassiveKindForCheck('99023201', 'The Competitive Heir'), '', 'Ortega must not match Master Passive.');

const gridSource = await readFile(path.join(projectRoot, 'src/grid/index.js'), 'utf8');
const multiplierSource = await readFile(path.join(projectRoot, 'src/data/power-multipliers.js'), 'utf8');
const multiplierContext = {};
vm.createContext(multiplierContext);
vm.runInContext(`${multiplierSource}\nthis.powerMultiplierForCheck = powerMultiplierForPassiveId; this.additionalEffectChanceMultiplierForCheck = additionalEffectChanceMultiplierForPassiveId; this.damageReductionForCheck = damageReductionForPassiveId; this.healingBoostForCheck = healingBoostForPassiveId; this.statusEffectReductionForCheck = statusEffectReductionForPassiveId;`, multiplierContext);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(16010601) },
  { kind: 'cap', value: 100 },
  'Attack-raised Sync Move power must expose its verified +100% cap.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(16012401) },
  { kind: 'cap', value: 120 },
  'Multi-stat Sync Move power must expose its verified +120% cap.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13010603) },
  { kind: 'fixed', value: 30 },
  'Numbered conditional power boosts must derive a dynamic 10% per level.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(16014603) },
  { kind: 'fixed', value: 30 },
  'Super-effective Max Move power boosts must use their numbered multiplier.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13011805) },
  { kind: 'fixed', value: 50 },
  'Grid conditional power-up families must expose their numbered multiplier.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13088005) },
  { kind: 'fixed', value: 50 },
  'Dark Zone Pokémon- and Sync-Move power boosts must expose their numbered multiplier.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13011005) },
  { kind: 'cap', value: 25 },
  'HP Advantage 5 must expose its verified +25% maximum at full HP.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13013604) },
  { kind: 'cap', value: 20 },
  'Low-HP power boosts must expose their verified maximum.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13010503) },
  { kind: 'cap', value: 18 },
  'Move-gauge power boosts must use six gauge slots for their maximum.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(16013701) },
  { kind: 'cap', value: 100 },
  'Move-gauge Sync Move power must expose its verified +100% maximum.',
);
assert.deepEqual(
  { ...multiplierContext.powerMultiplierForCheck(13085301) },
  { kind: 'fixed', value: 100 },
  'Explicit two-times power effects must not derive +10% from the ID suffix.',
);
for (const [passiveId, value, label] of [
  [13018703, 30, 'Flying Zone move power'],
  [13083203, 30, 'Ice Zone move power'],
  [13086202, 20, 'rainy team move power'],
  [16019609, 90, 'Ice Zone Sync Move power'],
  [16031909, 90, 'Defense-lowered target Sync Move power'],
  [16032003, 30, 'Poison Zone team Sync Move power'],
]) {
  assert.deepEqual(
    { ...multiplierContext.powerMultiplierForCheck(passiveId) },
    { kind: 'fixed', value },
    `${label} must expose its numbered multiplier.`,
  );
}
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010101),
  2,
  'Hostile Environment 1 must double a move’s original additional-effect chance.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010109),
  10,
  'Hostile Environment 9 must multiply a move’s original additional-effect chance by ten.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010201),
  2,
  'Aggravation 1 must double a move’s original interference chance.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010304),
  5,
  'On a Roll 4 must multiply a move’s original stat-reduction chance by five.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010401),
  2,
  'Critical Sting 1 must double the relevant chance when its critical-hit condition is met.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010505),
  6,
  'Swag Bag 5 must multiply a move’s original stat-boost chance by six.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010602),
  3,
  'Super Interference 2 must triple a move’s original status or interference chance.',
);
assert.equal(
  multiplierContext.additionalEffectChanceMultiplierForCheck(22010701),
  null,
  'Unexpected Benefit must not be presented as a generic chance multiplier because it also changes stat-drop ranks.',
);
assert.equal(
  multiplierContext.damageReductionForCheck(24011101),
  30,
  'Psychic Guard and the other single-user Type Guards must expose their verified 30% reduction.',
);
assert.equal(
  multiplierContext.damageReductionForCheck(24012001),
  30,
  'Group Type Guards must expose the same verified 30% reduction for every protected ally.',
);
assert.equal(
  multiplierContext.damageReductionForCheck(13022102),
  20,
  'Numbered conditional damage-reduction skills must derive 10% per rank.',
);
assert.equal(
  multiplierContext.damageReductionForCheck(13020409),
  90,
  'Lessen Recoil 9 must reduce recoil damage by 90%.',
);
assert.equal(
  multiplierContext.damageReductionForCheck(13025102),
  null,
  'Adjacent non-reduction passive families must not be presented as damage reduction.',
);
assert.equal(multiplierContext.healingBoostForCheck(11010201), 10, 'Master Healer 1 must expose its hidden +10% healing boost.');
assert.equal(multiplierContext.healingBoostForCheck(11010206), 60, 'Master Healer must derive a hidden +10% healing boost per rank.');
assert.equal(multiplierContext.healingBoostForCheck(11010104), null, 'First Aid already exposes its percentage in the official description.');
assert.equal(multiplierContext.statusEffectReductionForCheck(17020409), 90, 'Lessen Burn 9 must expose its hidden 90% mitigation.');
assert.equal(multiplierContext.statusEffectReductionForCheck(18040604), null, 'Ordinary activation-chance skills must not receive a redundant effect-reduction value.');
assert.equal(multiplierContext.powerMultiplierForCheck(99999999), null, 'Unknown effects must not guess a multiplier.');
const gridContext = {
  moveInfoByCellId: new Map(),
  moveNameByLocale: { ja: new Map([
    ['8201', 'カントーの分析'],
    ['8211', 'シンオウの結束'],
    ['8216', 'カロスの分析'],
    ['8225', 'パルデアの分析'],
    ['19001', 'ミニキズぐすりＧ'],
  ]) },
  language: () => 'ja',
  requestAnimationFrame: () => {},
};
vm.createContext(gridContext);
gridContext.MOVE_LEVEL_ICON_BASE = 'https://pomasters.github.io/SyncPairsTracker/images/';
vm.runInContext(`${gridSource}\nthis.normalizeGridLabelForCheck = normalizeGridLabel; this.requiredMoveLevelForCheck = requiredMoveLevel; this.moveLevelIconUrlForCheck = moveLevelIconUrl; this.fieldDurationInfoForCheck = fieldDurationInfo; this.maxEnergyCapForMoveLevelForCheck = maxEnergyCapForMoveLevel; this.tooltipIncludesPercentageForCheck = tooltipIncludesPercentage; this.appendDamageReductionForCheck = appendDamageReduction; this.relatedMovesForTooltipForCheck = relatedMovesForTooltip; this.powerBoostMoveScopeForCheck = powerBoostMoveScope;`, gridContext);
const powerScopeFixtures = new Map([
  [1, { name: 'ＥＦ時威力上昇３', description: 'フィールドがエレキフィールドのときは技の威力をあげる' }],
  [2, { name: 'ＥＦ時Ｂ技威力上昇５', description: 'フィールドがエレキフィールドのときはバディーズわざの威力をあげる' }],
  [3, { name: '急所時威力上昇２', description: '急所に当たったときに技の威力をあげる' }],
  [4, { name: 'Ｐ技Ｂ技威力上昇３', description: 'ポケモンのわざとバディーズわざの威力をあげる' }],
  [5, { name: '初Ｂ技後威力上昇３', description: '初めてバディーズわざを使ったあと技の威力をあげる' }],
  [6, { name: 'ＥＦ時技ゲージ加速２', description: 'フィールドがエレキフィールドのときはわざゲージが早くたまる' }],
  [11, { name: '抜群時威力上昇３', description: '効果抜群のときに技の威力をあげる' }],
  [12, { name: 'Ｂ技抜群時威力上昇３', description: '効果抜群のときにバディーズわざの威力をあげる' }],
  [13, { name: 'Ｐ技Ｂ技抜群時威力↑３', description: '効果抜群のときにポケモンのわざとバディーズわざの威力をあげる' }],
  [14, { name: '登場時次回抜群威力上昇', description: '登場したとき自分を次回抜群威力上昇状態にする' }],
]);
gridContext.passiveSkillDetails = (id, locale) => locale === 'ja' ? powerScopeFixtures.get(id) : null;
for (const [id, expected] of [
  [1, ['pokemon']], [2, ['sync']], [3, ['pokemon', 'sync', 'max']],
  [4, ['pokemon', 'sync']], [5, ['pokemon']], [6, []],
  [11, ['pokemon']], [12, ['sync']], [13, ['pokemon', 'sync']],
  [14, ['pokemon', 'sync', 'max']],
]) {
  assert.deepEqual([...gridContext.powerBoostMoveScopeForCheck({ passiveId: id }, { dataset: {} })], expected,
    'Grid power notes must distinguish regular moves, Sync Moves and the critical-hit exception.');
}
gridContext.passiveSkillDetails = (id, locale) => locale === 'en' ? new Map([
  [7, { name: 'Power Induction 3', description: 'Powers up the user’s moves when the terrain is Electric Terrain.' }],
  [10, { name: 'Maximum Super Powered 1', description: 'Powers up the user’s moves that are super effective. Powers up the user’s sync move that is super effective. Powers up the user’s max moves that are super effective.' }],
  [15, { name: 'Super Preparation 9', description: 'Applies the Supereffective ↑ Next effect to the user when its move is successful.' }],
]).get(id) : null;
assert.deepEqual([...gridContext.powerBoostMoveScopeForCheck({ passiveId: 7 }, { dataset: {} })], ['pokemon']);
assert.deepEqual([...gridContext.powerBoostMoveScopeForCheck({ passiveId: 8 }, { dataset: { tileName: 'ＥＦ時Ｂ技威力上昇５' } })], ['sync']);
assert.deepEqual([...gridContext.powerBoostMoveScopeForCheck({ passiveId: 9 }, { dataset: { tileName: 'Ｐ技Ｂ技ＢＤ技威力上昇３' } })], ['pokemon', 'sync', 'max']);
assert.deepEqual([...gridContext.powerBoostMoveScopeForCheck({ passiveId: 10 }, { dataset: {} })], ['pokemon', 'sync', 'max'],
  'Multi-sentence power skills must retain every affected move class.');
assert.deepEqual([...gridContext.powerBoostMoveScopeForCheck({ passiveId: 15 }, { dataset: {} })], ['pokemon', 'sync', 'max'],
  'The Supereffective Up Next state must include Pokémon, Sync and Max Moves.');
assert.equal(
  gridContext.normalizeGridLabelForCheck('Ｔ技：威力＋２５（強）　!'),
  'T技:威力+25(強) !',
  'Grid labels must render Latin text, spaces, and ASCII punctuation at half width.',
);
assert.equal(gridContext.requiredMoveLevelForCheck({ dataset: { level: '4' } }), 4);
assert.equal(gridContext.requiredMoveLevelForCheck({ dataset: {} }), 1, 'Tiles without data-level must default to move level 1.');
assert.equal(gridContext.moveLevelIconUrlForCheck(5), 'https://pomasters.github.io/SyncPairsTracker/images/5.png');
assert.equal(
  gridContext.tooltipIncludesPercentageForCheck({ textContent: 'Has a chance (40％) of activating.' }, 40),
  true,
  'Official percentages must suppress redundant enhancer details, including full-width punctuation.',
);
assert.equal(gridContext.tooltipIncludesPercentageForCheck({ textContent: 'Powers up the user’s moves.' }, 40), false);
gridContext.passiveSkillDetails = () => null;
gridContext.text = () => ({
  damageReduction: 'ダメージ軽減: {value}%',
  remainingDamageMultiplier: '受けるダメージ: ×{value}',
  recoilDamageMultiplier: '反動ダメージ: ×{value}',
  recoilStacking: '重複時は倍率を掛け合わせる（9＋5：0.1×0.5＝0.05倍、合計95%軽減）。',
});
gridContext.document = {
  createElement: () => ({
    className: '', textContent: '', children: [],
    append(child) { this.children.push(child); },
  }),
};
for (const [original, passiveId, reduction, expected] of [
  ['反動ダメージ軽減９', 13020409, 90, 'ダメージ軽減: 90% · 反動ダメージ: ×0.1'],
  ['反動ダメージを90%軽減する', 13020409, 90, '反動ダメージ: ×0.1'],
  ['被ダメージ軽減２', 13022102, 20, 'ダメージ軽減: 20% · 受けるダメージ: ×0.8'],
]) {
  const lines = [];
  const tooltip = {
    textContent: original,
    querySelector: () => null,
    append: (line) => lines.push(line),
  };
  gridContext.appendDamageReductionForCheck(tooltip, { passiveId, damageReduction: reduction });
  assert.equal(lines[0]?.textContent, expected, 'Damage reduction tooltips must name the affected damage and show its multiplier.');
  assert.equal(
    lines[0]?.children[0]?.textContent,
    passiveId === 13020409 ? gridContext.text().recoilStacking : undefined,
    'Only recoil reduction tooltips must explain multiplicative stacking.',
  );
}
assert.match(stylesSource, /\.be-recoil-stacking/, 'Recoil stacking instructions must have tooltip styling.');
assert.deepEqual(
  [...gridContext.relatedMovesForTooltipForCheck({
    recoversMoveUses: true,
    relatedMoves: [
      { moveId: '84', moveUses: 0 },
      { moveId: '12450', moveUses: 2 },
    ],
  })].map((move) => move.moveId),
  ['12450'],
  'Move-use recovery tooltips must omit unlimited moves from every recovered scope.',
);
assert.deepEqual(
  [...gridContext.relatedMovesForTooltipForCheck({
    recoversMoveUses: false,
    relatedMoves: [
      { moveId: '84', moveUses: 0 },
      { moveId: '12450', moveUses: 2 },
    ],
  })].map((move) => move.moveId),
  ['84', '12450'],
  'Non-recovery tooltips must preserve related unlimited moves.',
);
const namedRecoveryCandidates = [
  { moveId: '8201', moveUses: 1 },
  { moveId: '8211', moveUses: 2 },
  { moveId: '8216', moveUses: 1 },
  { moveId: '8225', moveUses: 1 },
  { moveId: '19001', moveUses: 2 },
];
[
  ['初カントーの分析回数０時技回数回復1', '8201'],
  ['初シンオウの結束回数０時技回数回復1', '8211'],
  ['初カロスの分析回数０時技回数回復1', '8216'],
  ['初パルデアの分析回数０時技回数回復1', '8225'],
  ['初ミニキズぐすりＧ回数０時技回数回復1', '19001'],
].forEach(([tileName, expectedMoveId]) => {
  assert.deepEqual(
    [...gridContext.relatedMovesForTooltipForCheck(
      { moveCandidates: namedRecoveryCandidates },
      { dataset: { tileName } },
    )].map((move) => move.moveId),
    [expectedMoveId],
    `${tileName} must show the affected move in its tooltip.`,
  );
});
assert.deepEqual(
  [1, 2, 3, 4, 5].map(gridContext.maxEnergyCapForMoveLevelForCheck),
  [62, 64, 66, 68, 70],
  'Each Move Level must expose only the corresponding maximum energy cap.',
);
assert.match(
  gridSource,
  /control\.disabled = Number\.isFinite\(cap\) && cap > maximum/,
  'Energy caps above the current Move Level maximum must be disabled.',
);
assert.match(
  gridSource,
  /document\.getElementById\(`energy-\$\{maximum\}`\)/,
  'Lowering Move Level must fall back to its highest allowed energy cap.',
);
assert.match(
  stylesSource,
  /input\[name="energy-radio"\]:disabled \+ \.radio-tile/,
  'Disabled energy-cap options must be visibly dimmed.',
);
assert.match(gridSource, /icon\.alt = accessibleLabel/, 'Move-level icons must retain localized fallback text.');
assert.match(stylesSource, /\.be-required-move-level-icon/, 'Move-level icons must have dedicated tooltip sizing.');
assert.match(
  gridSource,
  /title\.insertBefore\(line, titleText\)/,
  'Move-level icons must appear immediately before the tooltip title text.',
);
assert.doesNotMatch(
  stylesSource,
  /\.tooltip \.be-required-move-level\s*\{[^}]*background:/s,
  'Move-level requirements must not render as a separate tooltip block.',
);
assert.deepEqual(
  { ...gridContext.fieldDurationInfoForCheck(19020803, 'Extends the duration of sunny weather when the weather turns sunny while the user is on the field.') },
  { baseSeconds: 45, extensionSeconds: 30 },
  'Field Extension 3 must explain its approximately 30-second extension.',
);
assert.deepEqual(
  { ...gridContext.fieldDurationInfoForCheck(19061805, 'Makes the weather sunny the first time the user attacks. Extends the duration of sunny weather when the weather turns sunny while the user is on the field.') },
  { baseSeconds: 45, extensionSeconds: 50 },
  'Field-setting Extension 5 skills must explain both base duration and extension.',
);
assert.deepEqual(
  { ...gridContext.fieldDurationInfoForCheck(19020301, 'Turns the field of play’s terrain into Grassy Terrain after using the user’s sync move.') },
  { baseSeconds: 45, extensionSeconds: null },
  'Field-setting skills must explain the base field duration.',
);
assert.equal(
  gridContext.fieldDurationInfoForCheck(13010603, 'Powers up the user’s moves when the terrain is Grassy Terrain.'),
  null,
  'Skills that only benefit from an active field must not receive a duration explanation.',
);
assert.match(gridSource, /appendFieldDuration\(tooltip, moveInfo\)/, 'Grid tooltips must append verified field-duration details.');
assert.match(stylesSource, /\.be-field-duration/, 'Field-duration tooltip details must have dedicated styling.');
assert.match(gridSource, /appendAdditionalEffectChanceMultiplier\(tooltip, moveInfo\?\.additionalEffectChanceMultiplier\)/, 'Grid tooltips must append additional-effect chance multipliers.');
assert.match(stylesSource, /\.be-additional-effect-chance-multiplier/, 'Additional-effect chance multipliers must have dedicated tooltip styling.');
assert.match(gridSource, /appendHealingBoost\(tooltip, moveInfo\)/, 'Grid tooltips must append hidden healing boosts.');
assert.match(gridSource, /appendStatusEffectReduction\(tooltip, moveInfo\)/, 'Grid tooltips must append hidden status-effect mitigation.');
assert.match(stylesSource, /\.be-healing-boost/, 'Hidden healing boosts must use the shared tooltip styling.');
assert.match(stylesSource, /\.be-status-effect-reduction/, 'Hidden status-effect mitigation must use the shared tooltip styling.');
assert.match(dataIndexSource, /healingBoost: healingBoostForPassiveId\(ability\.passiveId\)/, 'Grid metadata must retain hidden healing boosts.');
assert.match(dataIndexSource, /statusEffectReduction: statusEffectReductionForPassiveId\(ability\.passiveId\)/, 'Grid metadata must retain hidden status-effect mitigation.');
assert.match(dataIndexSource, /moveUses: Number\(move\?\.uses\)/, 'Grid move metadata must retain finite move uses.');
assert.match(dataIndexSource, /moveGaugeCost: Number\(move\?\.gaugeDrain\)/, 'Grid move metadata must retain Move.json gauge cost.');
assert.match(
  dataIndexSource,
  /function relatedMoveIdsForAbilityPanel\(panel, ability\)/,
  'Grid move metadata must resolve related moves when the ability does not directly carry one.',
);
assert.match(
  dataIndexSource,
  /skillTemplate\.includes\('T技'\)/,
  'Generic passives that explicitly target a Trainer move must resolve that move.',
);
assert.match(
  dataIndexSource,
  /targetsTrainerMove && user === 'Trainer'/,
  'Generic Trainer-move passives must identify the actual Trainer move from pair data.',
);
assert.match(
  dataIndexSource,
  /skillTemplate\.includes\('P技'\)/,
  'Generic passives that explicitly target Pokemon moves must resolve every Pokemon move.',
);
assert.match(
  dataIndexSource,
  /skillTemplate\.includes\(' 技回数回復'\)/,
  'Generic move-use recovery passives must resolve the whole move set.',
);
assert.match(
  dataIndexSource,
  /skillTemplate\.includes\('P技後 回数回復'\)/,
  'Pokemon-move-triggered generic recovery must resolve the whole move set.',
);
assert.match(
  dataIndexSource,
  /function abilityRecoversMoveUses\(ability\)/,
  'Grid metadata must identify every move-use recovery effect.',
);
assert.match(
  dataIndexSource,
  /function recoveryMoveTargetScope\(ability\)/,
  'Category-wide move-use recovery must distinguish its target scope from its triggering move.',
);
const relatedMoveResolverSource = dataIndexSource.match(
  /function gridAbilitySkillTemplate\(ability\) \{[\s\S]*?\n\}\n\nfunction buildPairSkillIndex/,
)?.[0]?.replace(/\nfunction buildPairSkillIndex$/, '');
if (!relatedMoveResolverSource) throw new Error('Related-move resolver source is missing.');
const relatedMoveContext = {
  POMATOOLS_SKILL_ABBR: { ja: { 1902950: 'T技後 場に ゲージ加速{{value}}' } },
  trainerById: new Map([['10367000000', { monsterId: '3000', move1Id: 6216, move2Id: 8216, move3Id: 6217, move4Id: 13670 }]]),
  monsterById: new Map([['3000', { syncMoveId: 5000 }]]),
  moveById: new Map([
    ['5000', { user: 'Pokemon', category: 'Special', group: 'Sync', uses: 0 }],
    ['6216', { user: 'Pokemon', category: 'Special', group: 'Regular', uses: 0 }],
    ['8216', { user: 'Pokemon', category: 'Status', group: 'Regular', uses: 2 }],
    ['6217', { user: 'Pokemon', category: 'Special', group: 'Buddy', uses: 1 }],
    ['13670', { user: 'Trainer', category: 'Status', group: 'Regular', uses: 2 }],
  ]),
};
vm.createContext(relatedMoveContext);
vm.runInContext(`${relatedMoveResolverSource}\nthis.relatedMoveIdsForCheck = relatedMoveIdsForAbilityPanel; this.triggerMoveIdsForCheck = triggerMoveIdsForAbilityPanel;`, relatedMoveContext);
for (const [template, expected] of [
  ['Ｐ変化技使用時 ゲージ↑1', ['8216']],
  ['P物理技使用時 ゲージ↑1', []],
  ['P特殊技使用時 ゲージ↑1', ['6216', '6217']],
  ['P技使用時 ゲージ↑1', ['6216', '8216', '6217']],
  ['T技使用時 ゲージ↑1', ['13670']],
  ['初B技使用時 B技↑1', ['5000']],
  ['回数技使用時 ゲージ↑1', ['8216', '6217', '13670']],
  ['初B技後 P変化技 回数回復', []],
]) {
  relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = template;
  assert.deepEqual(
    [...relatedMoveContext.triggerMoveIdsForCheck(
      { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 6216 },
    )],
    expected,
    `Trigger moves must match the actual move category for ${template}, regardless of ability.moveId.`,
  );
}
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = 'T技後 場に ゲージ加速{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 0 },
  )],
  ['13670'],
  'A generic T-move passive must resolve Urbain’s Trainer move even without a direct moveId.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = 'P技使用時 ゲージ加速{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 0 },
  )],
  ['6216', '8216', '6217'],
  'A generic P-move passive must resolve every Pokemon move of the pair.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = '初B技後 技回数回復{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 0 },
  )],
  ['6216', '8216', '6217', '13670'],
  'A generic move-use recovery passive must resolve every move slot.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = 'P技後 回数回復{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 0 },
  )],
  ['6216', '8216', '6217', '13670'],
  'Pokemon-move-triggered generic recovery must include limited Trainer moves in its candidate scope.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = '技後 P技回数回復{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 6216 },
  )],
  ['6216', '8216', '6217'],
  'Category-wide Pokemon-move recovery must not mistake its triggering moveId for the only target.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = '初B技後 P変化技 回数回復{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 0 },
  )],
  ['8216'],
  'Pokemon status-move recovery must resolve only status moves in its target category.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = '初B技後 S技 回数回復{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 0 },
  )],
  ['6217'],
  'Syncro move-use recovery must resolve only Buddy moves.',
);
relatedMoveContext.POMATOOLS_SKILL_ABBR.ja[1902950] = 'T技後 場に ゲージ加速{{value}}';
assert.deepEqual(
  [...relatedMoveContext.relatedMoveIdsForCheck(
    { trainerId: '10367000000' }, { passiveId: 19029509, moveId: 6216 },
  )],
  ['6216'],
  'A direct ability moveId must take priority over inferred Trainer moves.',
);
assert.match(
  gridSource,
  /copy\.moveUses\.replace\('\{value\}', String\(relatedMove\.moveUses\)\)/,
  'Related move tooltips must display finite move uses.',
);
assert.match(
  gridSource,
  /relatedMove\.moveAccuracy > 0[\s\S]*relatedMove\.moveGaugeCost > 0[\s\S]*relatedMove\.moveUses > 0/,
  'Related move gauge cost must follow accuracy and precede finite uses.',
);
assert.match(i18nSource, /moveGaugeCost: '招式計量槽 \{value\}'/, 'Move gauge cost must have localized tooltip copy.');
assert.match(
  gridSource,
  /moveInfo\?\.recoversMoveUses[\s\S]*relatedMoves\.filter\(\(relatedMove\) => relatedMove\.moveUses > 0\)/,
  'Every move-use recovery tooltip must omit moves with unlimited uses.',
);
assert.match(i18nSource, /affectedMoves: '受影響的次數限制招式'/, 'Affected limited-use move labels must be localized.');
assert.match(
  gridSource,
  /name\.textContent = \[copy\.relatedMove\.replace\('\{name\}', moveName\), \.\.\.stats\]\.join/,
  'Related move power, accuracy, and uses must follow the move name.',
);
assert.match(gridSource, /relatedMoves\.forEach/, 'Tooltips must show every related Pokemon move for generic P-move passives.');

console.log('Check passed: build, metadata, syntax and committed artifact are valid.');
