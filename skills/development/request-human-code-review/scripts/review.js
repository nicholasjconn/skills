'use strict';

const byId = id => document.getElementById(id);
const editor = byId('editor');
const commentBody = byId('comment-body');
const generalThread = byId('general-thread');
const generalCommentCount = byId('general-comment-count');
const addGeneralComment = byId('add-general-comment');
const submitDialog = byId('submit-dialog');
const reviewSummary = byId('review-summary');
const layoutSelect = byId('diff-layout');
const masthead = document.querySelector('.masthead');
const fileReviewActions = byId('file-review-actions');
const narrow = matchMedia('(max-width: 780px)');
const changes = {A: 'Added', D: 'Deleted', M: 'Modified', R: 'Renamed', C: 'Copied', T: 'Type changed', '?': 'Untracked'};
const sides = {old: 'Baseline', new: 'Updated'};
const CONTEXT_PAGE = 20;
const views = [];
const deletingComments = new Set();
let layoutOverride;
let layout = narrow.matches ? 'unified' : 'split';
let comments = [];
let selection = null;
let selectionFeedback = null;
let dragging = null;
let pressedSelection = null;
let editing = null;
let savingComment = false;
let submitting = false;
let baselineWidth = 50;
let editorRevealFrame = null;
const collapsedFolders = new WeakSet();
let foldersToggledWhileFiltering = null;
let reviewActionsTrigger = null;
let reviewActionsHasNativeInvoker = false;
let returnUrl = null;
let readOnly = false;
let feedbackDisabled = false;
const nativeReviewPopover = typeof fileReviewActions.showPopover === 'function';
if (nativeReviewPopover) {
  fileReviewActions.setAttribute('popover', 'manual');
  fileReviewActions.hidden = false;
  fileReviewActions.addEventListener('toggle', () => {
    if (!fileReviewActionsOpen()) dismissFileReviewActions();
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(className, text) {
  const node = element('button', className, text);
  node.type = 'button';
  return node;
}

function markChangedText(source, changes) {
  const walker = document.createTreeWalker(source, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let offset = 0;
  let next = 0;
  for (const node of nodes) {
    const start = offset;
    offset += node.length;
    if (next === changes.length) break;
    if (!node.length || changes[next][0] >= offset) continue;
    const text = document.createDocumentFragment();
    let cursor = 0;
    while (next < changes.length && changes[next][0] < offset) {
      const [from, to] = changes[next];
      const first = Math.max(0, from - start);
      const last = Math.min(node.length, to - start);
      if (cursor < first) text.append(node.data.slice(cursor, first));
      text.append(element('span', 'intraline-change', node.data.slice(first, last)));
      cursor = last;
      if (to > offset) break;
      next++;
    }
    if (cursor < node.length) text.append(node.data.slice(cursor));
    node.replaceWith(text);
  }
}

function resizeDivider(handle, {current, limits, update, scale, step, preview}) {
  const clamp = (value, [min, max]) => Math.min(max, Math.max(min, Math.round(value)));
  function setValue(value, bounds = limits()) {
    value = clamp(value, bounds);
    update(value);
    const [min, max] = bounds;
    handle.setAttribute('aria-valuemin', min);
    handle.setAttribute('aria-valuemax', max);
    handle.setAttribute('aria-valuenow', value);
  }
  let drag;
  const dragValue = clientX => clamp(drag.initial + (clientX - drag.x) * drag.scale, drag.bounds);
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    handle.focus({preventScroll: true});
    handle.setPointerCapture(event.pointerId);
    drag = {id: event.pointerId, x: event.clientX, initial: current(), scale: scale(), bounds: limits()};
    handle.dataset.resizing = '';
  });
  handle.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const value = dragValue(event.clientX);
    if (preview) preview(value - drag.initial);
    else setValue(value, drag.bounds);
  });
  handle.addEventListener('pointerup', event => {
    if (preview && drag?.id === event.pointerId) setValue(dragValue(event.clientX));
  });
  handle.addEventListener('lostpointercapture', () => {
    drag = null;
    preview?.(0);
    delete handle.dataset.resizing;
  });
  handle.addEventListener('keydown', event => {
    const [min, max] = limits();
    const value = current();
    const values = {ArrowLeft: value - step, ArrowRight: value + step, Home: min, End: max};
    if (!Object.hasOwn(values, event.key)) return;
    event.preventDefault();
    setValue(values[event.key], [min, max]);
  });
  return () => setValue(current());
}

function splitDivider(block) {
  const handle = element('div', 'resize-handle split-divider');
  handle.tabIndex = 0;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', 'Baseline and Updated widths');
  const sync = resizeDivider(handle, {
    current: () => baselineWidth,
    limits: () => [20, 80],
    scale: () => 100 / Math.max(1, block.clientWidth - 8),
    step: 5,
    update: value => {
      baselineWidth = value;
      byId('diffs').style.setProperty('--baseline-share', value / 100);
      byId('diffs').querySelectorAll('.split-divider').forEach(divider => divider.setAttribute('aria-valuenow', value));
    },
  });
  sync();
  return handle;
}

function setupSidebar() {
  const workspace = byId('workspace');
  const sidebar = byId('file-sidebar');
  const files = byId('changed-files');
  const bulk = byId('bulk-tools');
  const divider = byId('sidebar-divider');
  const toggle = byId('toggle-files');
  const limits = () => {
    const style = getComputedStyle(workspace);
    const innerWidth = workspace.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const minWidth = 216;
    return [minWidth, Math.max(minWidth, Math.floor(innerWidth * .45))];
  };
  function setExpanded(expanded) {
    workspace.classList.toggle('sidebar-hidden', !expanded);
    files.hidden = divider.hidden = !expanded;
    bulk.hidden = !expanded || !views.length;
    const label = expanded ? 'Collapse changed files' : 'Expand changed files';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('aria-expanded', String(expanded));
  }
  setExpanded(true);
  const sync = resizeDivider(divider, {
    current: () => sidebar.offsetWidth,
    limits,
    scale: () => 1,
    step: 16,
    // Move only the divider during a drag. Reflow the diff once on release.
    preview: offset => divider.style.setProperty('--drag-offset', `${offset}px`),
    update: width => workspace.style.setProperty('--sidebar-width', `${width}px`),
  });
  const syncWhenVisible = () => { if (!files.hidden && !narrow.matches) sync(); };
  toggle.addEventListener('click', () => {
    setExpanded(files.hidden);
    syncWhenVisible();
  });
  window.addEventListener('resize', syncWhenVisible);
  syncWhenVisible();
}

function lineStats(file) {
  const stats = element('span', 'line-stats');
  const description = `${file.additions} added, ${file.deletions} removed`;
  stats.setAttribute('role', 'group');
  stats.setAttribute('aria-label', description);
  stats.title = description;
  stats.append(element('span', 'added-count', `+${file.additions}`), element('span', 'removed-count', `−${file.deletions}`));
  return stats;
}

async function request(route, data) {
  let response;
  try {
    response = await fetch(route, data === undefined ? {} : {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data),
    });
  } catch {
    throw new Error('The review server did not answer.');
  }
  let value;
  try {
    value = await response.json();
  } catch {
    throw new Error(`The review server sent an unreadable response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw new Error(value?.error || `The review server returned HTTP ${response.status}.`);
  return value;
}

function showError(error, node = byId('error')) {
  node.textContent = error?.message ?? '';
  node.hidden = !error;
}

function updateProgress() {
  byId('progress').textContent = readOnly
    ? countLabel(views.length, 'file')
    : `${views.filter(view => view.file.reviewed).length} / ${views.length} reviewed`;
}

function countLabel(count, singular) {
  return `${count.toLocaleString()} ${singular}${count === 1 ? '' : 's'}`;
}

function isGeneralComment(comment) {
  return comment.scope === 'general' || comment.file == null;
}

function updateGeneralCommentCount() {
  const count = comments.filter(isGeneralComment).length;
  generalCommentCount.textContent = countLabel(count, 'comment');
}

function updateReviewCommentTotal() {
  const total = byId('review-comment-total');
  const label = countLabel(comments.length, 'comment');
  if (total.textContent !== label) total.textContent = label;
}

function reviewMarkAvailable() {
  return !editing && !savingComment && !submitting && !views.some(view => view.savingMark);
}

function fileMarkAvailable(view) {
  return !savingComment && !submitting && !view.savingMark && editing?.view !== view;
}

function commentActionAvailable(view, id) {
  return !editing && !savingComment && !submitting && !view?.savingMark && !deletingComments.has(id);
}

function fileReviewActionsOpen() {
  return nativeReviewPopover ? fileReviewActions.matches(':popover-open') : !fileReviewActions.hidden;
}

function dismissFileReviewActions() {
  const open = fileReviewActionsOpen();
  const trigger = reviewActionsTrigger;
  if (!open && !trigger) return;
  reviewActionsTrigger = null;
  trigger?.setAttribute('aria-expanded', 'false');
  if (nativeReviewPopover) {
    if (open) fileReviewActions.hidePopover();
  } else {
    fileReviewActions.hidden = true;
  }
  return trigger;
}

function dismissReviewActionsOutside(event) {
  if (!fileReviewActions.contains(event.target) && !reviewActionsTrigger?.contains(event.target)) {
    dismissFileReviewActions();
  }
}

document.addEventListener('pointerdown', dismissReviewActionsOutside, true);
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !fileReviewActionsOpen()) return;
  event.preventDefault();
  event.stopPropagation();
  dismissFileReviewActions()?.focus({preventScroll: true});
}, true);
document.addEventListener('focusin', dismissReviewActionsOutside);
fileReviewActions.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || reviewActionsHasNativeInvoker) return;
  dismissFileReviewActions()?.focus({preventScroll: true});
  if (event.shiftKey) event.preventDefault();
});
window.addEventListener('scroll', dismissFileReviewActions, {passive: true});
byId('file-list').addEventListener('scroll', dismissFileReviewActions, {passive: true});
window.addEventListener('resize', dismissFileReviewActions);

function openFileReviewActions(event, trigger, view, folder) {
  const toggled = event.type === 'click' && reviewActionsTrigger === trigger && fileReviewActionsOpen();
  dismissFileReviewActions();
  if (toggled) return;
  reviewActionsTrigger = trigger;
  const disclosure = folder?.firstElementChild.firstElementChild;
  const path = view ? view.file.path : disclosure.title;
  const title = element('p', 'review-actions-path', path);
  title.title = path;
  fileReviewActions.replaceChildren(title);
  function addAction(label, action, disabled = false) {
    const control = button('', label);
    control.disabled = disabled || !reviewMarkAvailable();
    control.addEventListener('click', () => {
      dismissFileReviewActions()?.focus({preventScroll: true});
      if (reviewMarkAvailable()) action();
    });
    fileReviewActions.append(control);
  }
  if (view) {
    addAction(view.file.reviewed ? 'File already reviewed' : 'Mark file reviewed',
      () => saveReviewMarks([view], true), view.file.reviewed);
  } else {
    const targets = views.filter(item => folder.contains(item.listItem));
    const count = countLabel(targets.length, 'file');
    const label = targets.every(item => item.file.reviewed)
      ? `Collapse ${path} diffs (${count})`
      : `Mark ${path} reviewed (${count})`;
    addAction(label, () => saveReviewMarks(targets, true, {folder}));
  }
  trigger.focus({preventScroll: true});
  fileReviewActions.style.left = '8px';
  fileReviewActions.style.top = '8px';
  if (nativeReviewPopover) {
    fileReviewActions.showPopover({
      // Browsers with the original Popover API ignore this option.
      get source() {
        reviewActionsHasNativeInvoker = true;
        return trigger;
      },
    });
  } else {
    fileReviewActions.hidden = false;
  }
  trigger.setAttribute('aria-expanded', 'true');
  const anchor = trigger.getBoundingClientRect();
  const atPointer = event.type === 'contextmenu' && (event.clientX || event.clientY);
  const x = atPointer ? event.clientX : anchor.right - fileReviewActions.offsetWidth;
  const below = anchor.bottom + 4;
  const anchoredY = below + fileReviewActions.offsetHeight <= innerHeight - 8
    ? below : anchor.top - fileReviewActions.offsetHeight - 4;
  const y = atPointer ? event.clientY : anchoredY;
  fileReviewActions.style.left = `${Math.max(8, Math.min(x, innerWidth - fileReviewActions.offsetWidth - 8))}px`;
  fileReviewActions.style.top = `${Math.max(8, Math.min(y, innerHeight - fileReviewActions.offsetHeight - 8))}px`;
  (fileReviewActions.querySelector('button:enabled') ?? fileReviewActions).focus({preventScroll: true});
}

function fileReviewTrigger(row, path, view, folder) {
  const trigger = button('row-review-actions', '⋯');
  const label = `Review actions for ${path}`;
  trigger.title = label;
  trigger.setAttribute('aria-label', label);
  trigger.setAttribute('aria-controls', fileReviewActions.id);
  trigger.setAttribute('aria-expanded', 'false');
  const open = event => openFileReviewActions(event, trigger, view, folder);
  trigger.addEventListener('click', event => {
    event.preventDefault();
    open(event);
  });
  row.addEventListener('contextmenu', event => {
    event.preventDefault();
    open(event);
  });
  return trigger;
}

function setFolderExpanded(folder, expanded) {
  const children = folder.lastElementChild;
  if (children.hidden === !expanded) return;
  children.hidden = !expanded;
  folder.firstElementChild.firstElementChild.setAttribute('aria-expanded', String(expanded));
}

function changeFolderExpansion(folder, expanded) {
  if (expanded) collapsedFolders.delete(folder);
  else collapsedFolders.add(folder);
  foldersToggledWhileFiltering?.add(folder);
  setFolderExpanded(folder, expanded);
}

function renderFileList() {
  const root = byId('file-list');
  const directories = new Map();
  for (const view of views) {
    const segments = view.file.path.split('/');
    segments.pop();
    let parent = root;
    let path = '';
    for (const name of segments) {
      path += `${name}/`;
      if (!directories.has(path)) {
        const folder = element('li', 'file-folder');
        const row = element('div', 'folder-row');
        const label = button('folder-label');
        label.title = path;
        const reviewed = element('span', 'folder-reviewed', '✓');
        reviewed.setAttribute('role', 'img');
        reviewed.setAttribute('aria-label', 'All changed files reviewed');
        label.append(element('span', '', name || '/'), reviewed);
        const children = element('ul', 'folder-files');
        children.id = `folder-files-${directories.size}`;
        label.setAttribute('aria-controls', children.id);
        label.setAttribute('aria-expanded', 'true');
        label.addEventListener('click', () => {
          changeFolderExpansion(folder, children.hidden);
          if (!byId('bulk-options').hidden) updateBulkControls();
        });
        if (!readOnly) row.append(label, fileReviewTrigger(label, path, null, folder));
        else row.append(label);
        folder.append(row, children);
        parent.append(folder);
        directories.set(path, children);
      }
      parent = directories.get(path);
    }
    if (!readOnly) view.listItem.append(fileReviewTrigger(view.link, view.file.path, view));
    parent.append(view.listItem);
  }
}

function updateFileFilter() {
  const query = byId('bulk-filter').value.trim().toLowerCase().replace(/\/\*$/, '/');
  const folders = [...byId('file-list').querySelectorAll('.file-folder')];
  if (query) foldersToggledWhileFiltering ??= new WeakSet();
  else foldersToggledWhileFiltering = null;
  for (const view of views) {
    const path = view.file.path.toLowerCase();
    const matches = query.endsWith('/') ? path.startsWith(query) : path.includes(query);
    view.listItem.hidden = !matches;
  }
  // Visit children first so each folder can inherit their visibility.
  for (const folder of folders.reverse()) {
    folder.hidden = [...folder.lastElementChild.children].every(child => child.hidden);
    const autoExpand = Boolean(query) && !foldersToggledWhileFiltering.has(folder);
    setFolderExpanded(folder, autoExpand || !collapsedFolders.has(folder));
  }
  byId('no-matching-files').hidden = !query || views.some(view => !view.listItem.hidden);
  updateBulkControls();
}

function visibleBulkCandidates() {
  return views.filter(view => !view.file.reviewed && !view.listItem.hidden &&
    !view.listItem.closest('.folder-files[hidden]'));
}

function selectedForReview() {
  return views.filter(view => !view.file.reviewed && view.selectFile.checked);
}

function updateBulkControls() {
  if (readOnly) return;
  const selecting = !byId('bulk-options').hidden;
  const busy = views.some(view => view.savingMark);
  for (const view of views) {
    view.selectFile.hidden = !selecting;
    view.selectFile.disabled = !selecting || busy || view.file.reviewed;
    if (view.listItem.hidden || !selecting) view.selectFile.checked = false;
  }
  const candidates = selecting ? visibleBulkCandidates() : [];
  const visibleCount = candidates.filter(view => view.selectFile.checked).length;
  const selectVisible = byId('select-visible');
  selectVisible.disabled = busy || !candidates.length;
  selectVisible.checked = visibleCount > 0 && visibleCount === candidates.length;
  selectVisible.indeterminate = visibleCount > 0 && visibleCount < candidates.length;
  const count = selecting ? selectedForReview().length : 0;
  const collapsedCount = count - visibleCount;
  const submit = byId('mark-selected');
  submit.disabled = !reviewMarkAvailable() || count === 0;
  const label = count ? `Mark ${count} reviewed` : 'Mark selected reviewed';
  submit.textContent = collapsedCount ? `${label} (${collapsedCount} in collapsed folders)` : label;
  byId('bulk-filter').disabled = busy;
  byId('toggle-bulk').disabled = busy;
}

byId('toggle-bulk').addEventListener('click', () => {
  const options = byId('bulk-options');
  options.hidden = !options.hidden;
  const toggle = byId('toggle-bulk');
  toggle.setAttribute('aria-expanded', String(!options.hidden));
  toggle.textContent = options.hidden ? 'Select files' : 'Done selecting';
  if (options.hidden) byId('bulk-filter').value = '';
  else byId('bulk-filter').focus();
  updateFileFilter();
});
byId('bulk-filter').addEventListener('input', updateFileFilter);
byId('select-visible').addEventListener('change', event => {
  for (const view of visibleBulkCandidates()) view.selectFile.checked = event.target.checked;
  updateBulkControls();
});
byId('mark-selected').addEventListener('click', () => {
  if (!reviewMarkAvailable()) return;
  const selected = selectedForReview();
  if (selected.length) saveReviewMarks(selected, true);
});

function updateReviewActions() {
  if (fileReviewActionsOpen()) dismissFileReviewActions()?.focus({preventScroll: true});
  byId('submit-review').disabled = Boolean(editing) || savingComment || submitting || deletingComments.size > 0 || views.some(view => view.savingMark);
  layoutSelect.disabled = Boolean(editing) || submitting;
  addGeneralComment.disabled = !commentActionAvailable(null);
  generalThread.querySelectorAll('.comment-actions button').forEach(action => {
    action.disabled = !commentActionAvailable(null, action.closest('.comment').dataset.commentId);
  });
  views.forEach(view => {
    view.mark.disabled = !fileMarkAvailable(view);
    view.commentOnFile.disabled = !commentActionAvailable(view);
    view.addComment.disabled = selection?.view !== view || !commentActionAvailable(view);
    view.body.querySelectorAll('.comment-actions button').forEach(action => {
      action.disabled = !commentActionAvailable(view, action.closest('.comment').dataset.commentId);
    });
  });
  updateBulkControls();
}

function collapseFolderDiffs(folder, targets) {
  const focusInsideFolder = folder.lastElementChild.contains(document.activeElement);
  for (const view of targets) view.setExpanded(false);
  changeFolderExpansion(folder, false);
  if (focusInsideFolder) {
    folder.firstElementChild.firstElementChild.focus({preventScroll: true});
  }
}

async function saveReviewMarks(targets, reviewed, {scrollTo = null, folder = null} = {}) {
  if (readOnly || !targets.every(fileMarkAvailable)) return;
  const changed = targets.filter(view => view.file.reviewed !== reviewed);
  if (!changed.length) {
    if (folder) {
      collapseFolderDiffs(folder, targets);
      updateBulkControls();
    }
    return;
  }
  const before = changed.map(view => ({view, reviewed: view.file.reviewed, expanded: !view.body.hidden}));
  const focused = scrollTo?.mark === document.activeElement;
  for (const view of targets) view.savingMark = true;
  for (const view of changed) {
    view.file.reviewed = reviewed;
    view.updateMark();
    if (!folder) view.setExpanded(!reviewed);
  }
  if (scrollTo && reviewed && before[0]?.expanded && scrollTo.body.hidden) {
    scrollTo.panel.scrollIntoView({block: 'start'});
  }
  if (focused && reviewed) scrollTo.toggle.focus({preventScroll: true});
  updateProgress();
  updateReviewActions();
  showError(null);
  try {
    await request('reviewed', {files: changed.map(view => String(view.index)), reviewed});
    if (reviewed) for (const view of changed) view.selectFile.checked = false;
    if (folder) collapseFolderDiffs(folder, targets);
  } catch (error) {
    for (const previous of before) {
      const {view} = previous;
      view.file.reviewed = previous.reviewed;
      if (!folder && view.body.hidden === reviewed) view.setExpanded(previous.expanded);
    }
    updateProgress();
    showError(error);
  } finally {
    for (const view of targets) {
      view.updateMark();
      view.savingMark = false;
    }
    updateReviewActions();
  }
}

function clearSelection() {
  pressedSelection = null;
  if (dragging) {
    delete dragging.view.diff.dataset.selecting;
    dragging = null;
  }
  window.getSelection().removeAllRanges();
  updateSelection();
}

class FileView {
  constructor(file, index) {
    this.file = file;
    this.index = index;
    this.sources = [];
    this.rows = file.rows;
    this.hasCode = file.rows.some(row => row.kind === 'hunk');
    this.shown = false;
    this.savingMark = false;
    this.panel = element('section', 'file-card');
    const header = element('header', 'file-heading');
    const name = element('div', 'file-name');
    const title = element('h2');
    const path = file.old_path && file.new_path && file.old_path !== file.new_path
      ? `${file.old_path} → ${file.new_path}` : file.path;
    this.toggle = button('file-toggle', path);
    this.toggle.id = `file-title-${index}`;
    this.toggle.setAttribute('aria-label', path);
    this.toggle.setAttribute('aria-controls', `file-body-${index}`);
    title.append(this.toggle);
    this.change = element('p', 'file-change', changes[file.change]);
    const media = file.media;
    if (media.binary || media.image) {
      const bytes = side => side.present ? (side.size === null ? 'size unknown' : `${side.size.toLocaleString()} B`) : 'absent';
      this.change.textContent += ` · ${media.binary ? 'Binary · ' : ''}${bytes(media.old)} → ${bytes(media.new)}`;
    }
    this.commentCount = element('span', 'comment-count');
    this.commentCount.setAttribute('aria-live', 'polite');
    this.updateCommentCount();
    const metrics = element('div', 'file-metrics');
    metrics.append(this.change, lineStats(file), this.commentCount);
    name.append(title, metrics);
    const actions = element('div', 'actions');
    const reviewed = element('label', 'reviewed');
    this.mark = element('input');
    this.mark.type = 'checkbox';
    this.mark.checked = file.reviewed;
    this.mark.setAttribute('aria-label', `Reviewed ${file.path}`);
    reviewed.append(this.mark, document.createTextNode('Reviewed'));
    this.commentOnFile = button('comment-on-file', 'Comment on file');
    this.commentOnFile.addEventListener('click', () => openEditor({view: this}));
    this.addComment = button('add-comment', 'Comment on code');
    this.addComment.title = 'Select code to leave an inline comment';
    this.addComment.disabled = true;
    this.addComment.hidden = true;
    this.selectionHint = element('p', 'selection-hint');
    this.selectionHint.id = `selection-hint-${index}`;
    this.selectionHint.setAttribute('role', 'status');
    this.addComment.setAttribute('aria-describedby', this.selectionHint.id);
    actions.append(reviewed, this.commentOnFile, this.addComment);
    header.append(name, actions, this.selectionHint);
    this.body = element('div', 'file-body');
    this.body.id = `file-body-${index}`;
    this.fileThread = element('div', 'file-thread');
    this.fileThread.hidden = true;
    this.media = element('div');
    this.media.hidden = true;
    this.diff = element('div', 'diff');
    this.diff.tabIndex = 0;
    this.diff.hidden = media.binary && file.rows.length === 0;
    this.body.append(this.fileThread, this.media, this.diff);
    this.panel.append(header, this.body);
    this.panel.dataset.index = index;
    this.panel.setAttribute('aria-labelledby', this.toggle.id);
    this.setExpanded(!file.reviewed, false);

    this.link = button('file-link');
    this.selectFile = element('input', 'select-file');
    this.selectFile.type = 'checkbox';
    this.selectFile.hidden = true;
    this.selectFile.setAttribute('aria-label', `Select ${file.path}`);
    this.selectFile.addEventListener('change', updateBulkControls);
    this.listItem = element('li', 'file-list-item');
    this.listItem.append(this.selectFile, this.link);
    const stats = lineStats(file);
    stats.id = `line-stats-${index}`;
    const basename = element('span', 'file-basename', file.path.slice(file.path.lastIndexOf('/') + 1));
    this.link.title = file.path;
    this.link.append(element('span', 'file-status'), basename, stats);
    this.link.setAttribute('aria-describedby', stats.id);
    this.link.setAttribute('aria-controls', this.body.id);
    this.updateMark();
    this.link.addEventListener('click', () => {
      this.setExpanded(true);
      this.panel.scrollIntoView({block: 'start'});
      this.toggle.focus({preventScroll: true});
    });
    this.toggle.addEventListener('click', () => this.setExpanded(this.body.hidden));
    this.diff.addEventListener('pointerdown', event => {
      const cell = event.target.closest('.diff-cell:not(.blank)');
      dragging = cell && event.button === 0 ? {view: this, side: cell.dataset.side} : null;
      if (dragging) this.diff.dataset.selecting = dragging.side;
      else delete this.diff.dataset.selecting;
    });
    if (!readOnly) {
      this.mark.addEventListener('change', () => saveReviewMarks([this], this.mark.checked, {scrollTo: this}));
    }
    if (!feedbackDisabled) {
      this.diff.addEventListener('click', () => requestAnimationFrame(updateSelection));
      this.addComment.addEventListener('pointerdown', event => {
        if (selection?.view !== this) return;
        pressedSelection = selection;
        event.preventDefault();
      });
      this.addComment.addEventListener('click', () => {
        const target = pressedSelection ?? selection;
        pressedSelection = null;
        if (target?.view === this) openEditor(target);
      });
    }
  }

  setExpanded(expanded, show = true) {
    if (!expanded && editing?.view === this) return;
    if (!expanded && (selection?.view === this || selectionFeedback?.view === this)) clearSelection();
    this.body.hidden = !expanded;
    this.toggle.setAttribute('aria-expanded', String(expanded));
    this.addComment.hidden = !expanded || !this.hasCode;
    if (expanded && show) this.show();
  }

  // The rows are already in the page. Building their elements waits until the file is in view.
  show() {
    if (this.shown) return;
    this.shown = true;
    renderImagePreview(this.media, this.index, this.file.media, sides);
    this.render();
  }

  updateMark() {
    if (readOnly) {
      this.link.firstChild.textContent = this.file.change;
      this.link.firstChild.title = changes[this.file.change];
      this.link.setAttribute('aria-label', `${this.file.path}, ${changes[this.file.change]}`);
      return;
    }
    this.mark.checked = this.file.reviewed;
    this.listItem.classList.toggle('is-reviewed', this.file.reviewed);
    this.link.firstChild.textContent = this.file.reviewed ? '✓' : this.file.change;
    this.link.firstChild.title = this.file.reviewed ? 'Reviewed' : changes[this.file.change];
    this.link.setAttribute('aria-label', `${this.file.path}, ${this.file.reviewed ? 'reviewed' : 'needs review'}`);
  }

  updateCommentCount() {
    const count = comments.filter(comment => !isGeneralComment(comment) && Number(comment.file) === this.index).length;
    this.commentCount.textContent = countLabel(count, 'comment');
  }

  cell({row, index}, side, line, unified = false) {
    const cell = element('div', `diff-cell ${row.kind}`);
    cell.dataset.side = side;
    const code = element('span', 'source');
    const markup = row[`${side === 'both' ? 'new' : side}_html`];
    if (markup !== undefined) code.innerHTML = markup;
    if (code.textContent !== row.text) code.textContent = row.text;
    if (row.inline_changes) markChangedText(code, row.inline_changes);
    if (!row.text) code.textContent = '\n';
    if (row.no_newline) {
      code.classList.add('no-newline');
      code.title = 'No newline at end of file';
    }
    const gutters = unified ? ['old', 'new'] : [side];
    for (const gutter of gutters) cell.append(element('span', 'line-number', row[`${gutter}_line`] ?? ''));
    const sign = {add: '+', remove: '−'}[row.kind] ?? '';
    cell.append(element('span', 'line-sign', sign), code);
    this.sources.push({code, row, index, side, line: line ?? cell});
    return cell;
  }

  gapRow(gap) {
    const row = element('div', 'diff-gap');
    row.dataset.gapIndex = gap.index;
    for (const direction of ['down', 'up']) {
      if (!gap[direction]) continue;
      const expand = button('expand-context', `Expand ${direction}`);
      expand.dataset.direction = direction;
      expand.addEventListener('click', () => this.expandContext(gap, direction));
      row.append(expand);
    }
    const hiddenComments = comments.filter(comment => comment.side && !isGeneralComment(comment) && Number(comment.file) === this.index &&
      gap.index <= comment.end.row && comment.end.row < gap.index + gap.count).length;
    const lines = `${gap.count.toLocaleString()} unchanged ${gap.count === 1 ? 'line' : 'lines'}`;
    const marker = hiddenComments ? ` · ${countLabel(hiddenComments, 'comment')}` : '';
    row.append(element('span', 'hidden-context', lines + marker));
    return row;
  }

  // A file's hidden lines are fetched once, when the reviewer first expands one of its gaps.
  loadHidden() {
    this.hidden ??= request(`file/${this.index}/hidden`).then(hidden => {
      this.rows.filter(row => row.kind === 'gap').forEach((gap, position) => Object.assign(gap, hidden[position]));
    }, error => {
      this.hidden = null;
      throw error;
    });
    return this.hidden;
  }

  async expandContext(gap, direction) {
    const controls = this.diff.querySelector(`[data-gap-index="${gap.index}"]`);
    showError(null);
    if (!gap.text) {
      const buttons = [...controls.querySelectorAll('button')];
      for (const item of buttons) item.disabled = true;
      try {
        await this.loadHidden();
      } catch (error) {
        showError(error);
        return;
      } finally {
        for (const item of buttons) item.disabled = false;
      }
      // Another press may have expanded this gap while its lines were on the way.
      if (!this.rows.includes(gap)) return;
    }
    const fromTop = direction === 'down';
    const count = Math.min(CONTEXT_PAGE, gap.count);
    const first = fromTop ? gap.index : gap.index + gap.count - count;
    // The gap keeps every hidden line; origin is the row index of its first one.
    const origin = gap.origin ?? gap.index;
    const rows = Array.from({length: count}, (_, step) => {
      const offset = first + step - origin;
      const row = {kind: 'context', index: first + step, old_line: gap.old + offset, new_line: gap.new + offset, text: gap.text[offset]};
      if (gap.html) row.old_html = row.new_html = gap.html[offset];
      if (gap.no_newline && offset === gap.text.length - 1) row.no_newline = true;
      return row;
    });
    const remaining = {...gap, origin, count: gap.count - count, index: gap.index + (fromTop ? count : 0)};
    const replacement = remaining.count ? (fromTop ? [...rows, remaining] : [remaining, ...rows]) : rows;
    this.rows.splice(this.rows.indexOf(gap), 1, ...replacement);
    const active = document.activeElement;
    if (selection?.view === this || selectionFeedback?.view === this) clearSelection();
    this.render();
    if (active === commentBody && editing?.view === this) {
      commentBody.focus({preventScroll: true});
    } else if (active === document.body || controls.contains(active)) {
      const next = this.diff.querySelector(`[data-gap-index="${remaining.index}"] [data-direction="${direction}"]`);
      (next ?? this.diff).focus({preventScroll: true});
    }
  }

  render() {
    const rows = this.rows;
    const block = element('div', `diff-body ${layout}`);
    this.sources = [];
    this.diff.setAttribute('aria-label', layout === 'split' ? 'Side-by-side diff' : 'Unified diff');
    if (layout === 'unified') {
      rows.forEach(row => {
        if (row.kind === 'gap') block.append(this.gapRow(row));
        else if (row.kind === 'hunk' || row.kind === 'note') block.append(element('div', `diff-${row.kind}`, row.text));
        else block.append(this.cell({row, index: row.index}, {add: 'new', remove: 'old', context: 'both'}[row.kind], null, true));
      });
    } else {
      const before = element('div', 'diff-pane');
      const after = element('div', 'diff-pane');
      before.dataset.side = 'old';
      after.dataset.side = 'new';
      block.append(before, splitDivider(block), after);
      if (this.hasCode) {
        before.append(element('div', 'diff-side', sides.old));
        after.append(element('div', 'diff-side', sides.new));
      }
      const removed = [];
      const added = [];
      const pair = (oldEntry, newEntry) => {
        const line = {};
        line.old = oldEntry ? this.cell(oldEntry, 'old', line) : element('div', 'diff-cell blank');
        line.new = newEntry ? this.cell(newEntry, 'new', line) : element('div', 'diff-cell blank');
        before.append(line.old);
        after.append(line.new);
      };
      const flush = () => {
        for (let index = 0; index < Math.max(removed.length, added.length); index++) pair(removed[index], added[index]);
        removed.length = added.length = 0;
      };
      rows.forEach(row => {
        const entry = {row, index: row.index};
        if (row.kind === 'remove') removed.push(entry);
        else if (row.kind === 'add') added.push(entry);
        else {
          flush();
          if (row.kind === 'context') pair(entry, entry);
          else if (row.kind === 'gap') {
            before.append(this.gapRow(row));
            after.append(element('div', 'diff-gap'));
          }
          else if (row.kind === 'hunk') {
            const oldHunk = element('div', 'diff-hunk', row.old_range);
            const newHunk = element('div', 'diff-hunk', row.new_range);
            oldHunk.title = newHunk.title = row.text;
            before.append(oldHunk);
            after.append(newHunk);
          } else {
            const onAfter = row.text.startsWith('new ');
            before.append(element('div', 'diff-note', onAfter ? '' : row.text));
            after.append(element('div', 'diff-note', onAfter ? row.text : ''));
          }
        }
      });
      flush();
    }
    this.diff.replaceChildren(block);
    this.renderThreads();
  }

  renderThreads() {
    const focused = editor.contains(document.activeElement) ? document.activeElement : null;
    if (this.body.contains(editor)) document.body.append(editor);
    this.fileThread.replaceChildren();
    this.fileThread.hidden = true;
    this.diff.querySelectorAll('.inline-thread').forEach(thread => thread.remove());
    const block = this.shown && this.diff.firstElementChild;
    const lineCount = block?.firstElementChild?.childElementCount ?? 0;
    const threads = new Map();
    const anchor = target => {
      if (!target.side) {
        this.fileThread.hidden = false;
        return this.fileThread;
      }
      const point = this.sourceAt(target.side, target.end.row);
      if (!point) return null;
      if (!threads.has(point.line)) {
        const old = element('div', 'inline-thread');
        if (layout === 'unified') {
          point.line.after(old);
          threads.set(point.line, {old, new: old});
        } else {
          const next = element('div', 'inline-thread');
          point.line.old.after(old);
          point.line.new.after(next);
          threads.set(point.line, {old, new: next});
        }
      }
      return threads.get(point.line)[target.side];
    };
    for (const comment of comments.filter(item => !isGeneralComment(item) && Number(item.file) === this.index && item.id !== editing?.id)) {
      anchor(comment)?.append(commentArticle({...comment, view: this}));
    }
    if (editing?.view === this) anchor(editing)?.append(editor);
    if (focused && this.body.contains(editor)) focused.focus({preventScroll: true});
    if (layout === 'split' && block) block.style.setProperty('--rows', lineCount + threads.size);
  }

  sourceAt(side, index) {
    return this.sources.find(item => item.index === index && (item.side === side || item.side === 'both'));
  }
}

function commentArticle(target) {
  const entry = element('article', 'comment');
  entry.dataset.commentId = target.id;
  const header = element('div', 'comment-header');
  const actions = element('div', 'comment-actions');
  const edit = button('comment-edit', 'Edit');
  const remove = button('comment-delete', 'Delete');
  edit.disabled = remove.disabled = !commentActionAvailable(target.view, target.id);
  const label = target.side ? `comment on ${locationLabel(target)}`
    : target.view ? 'file comment' : 'general comment';
  edit.setAttribute('aria-label', `Edit ${label}`);
  remove.setAttribute('aria-label', `Delete ${label}`);
  edit.addEventListener('click', () => openEditor(target));
  remove.addEventListener('click', () => deleteSavedComment(target));
  if (target.view) {
    entry.addEventListener('mouseenter', () => { if (!editing && !selection) highlight(target); });
    entry.addEventListener('mouseleave', () => { if (!editing) highlight(null); });
  }
  if (target.pending) actions.append(element('span', 'saving-status', 'Saving…'));
  else actions.append(edit, remove);
  header.append(element('span', 'comment-location', locationLabel(target)), actions);
  entry.append(header, element('p', 'comment-body', target.body));
  return entry;
}

function renderGeneralComments() {
  const focused = editor.contains(document.activeElement) ? document.activeElement : null;
  if (generalThread.contains(editor)) document.body.append(editor);
  generalThread.replaceChildren();
  for (const comment of comments.filter(item => isGeneralComment(item) && item.id !== editing?.id)) {
    generalThread.append(commentArticle({...comment, view: null}));
  }
  if (editing && !editing.view) generalThread.append(editor);
  generalThread.hidden = generalThread.childElementCount === 0;
  if (focused && generalThread.contains(editor)) focused.focus({preventScroll: true});
}

function offsetInside(source, container, offset) {
  const before = document.createRange();
  before.selectNodeContents(source);
  before.setEnd(container, offset);
  return before.toString().length;
}

function nodeElement(node) {
  return node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
}

function locationLabel(target) {
  if (!target.side) return target.view ? 'File comment' : 'General comment';
  const line = point => point[`${target.side}_line`];
  const start = line(target.start);
  const end = line(target.end);
  const lines = start === end ? `Line ${start}` : `Lines ${start}–${end}`;
  return `${lines} in the ${sides[target.side].toLowerCase()} version`;
}

function selectedCode() {
  const native = window.getSelection();
  if (editing || savingComment || !native.rangeCount || native.isCollapsed) return null;
  const origin = nodeElement(native.anchorNode)?.closest('.diff-cell:not(.blank)');
  const card = origin?.closest('.file-card');
  const view = card && views[Number(card.dataset.index)];
  if (!view) return null;
  if (!view.diff.contains(native.focusNode)) return {view, message: 'Select code within one file to comment.'};
  const split = layout === 'split';
  const versionHint = 'Select code from one version to comment.';
  if (split && origin.dataset.side !== nodeElement(native.focusNode)?.closest('.diff-pane')?.dataset.side) {
    return {view, message: versionHint};
  }
  const range = native.getRangeAt(0);
  const parts = view.sources.filter(entry => (!split || entry.side === origin.dataset.side) && range.intersectsNode(entry.code)).map(entry => {
    const {code, row} = entry;
    const from = code.contains(range.startContainer) ? offsetInside(code, range.startContainer, range.startOffset) : 0;
    const to = code.contains(range.endContainer) ? offsetInside(code, range.endContainer, range.endOffset) : code.textContent.length;
    return {...entry, from, to};
  });
  const first = parts.findIndex(part => part.from < part.to);
  const last = parts.findLastIndex(part => part.from < part.to);
  if (first === -1) return null;
  const selected = parts.slice(first, last + 1);
  const changedSides = new Set(selected.map(part => part.side).filter(side => side !== 'both'));
  if (changedSides.size > 1) return {view, message: versionHint};
  if (view.rows.some(row => row.kind === 'gap' && parts[first].index < row.index && row.index < parts[last].index)) {
    return {view, message: 'Expand the hidden lines to comment on this selection.'};
  }
  const side = [...changedSides][0] ?? 'new';
  const startPart = parts[first];
  const endPart = parts[last];
  const start = {...startPart.row, row: startPart.index, column: Math.min(startPart.from, startPart.row.text.length) + 1};
  const end = {...endPart.row, row: endPart.index, column: Math.min(endPart.to, endPart.row.text.length) + 1};
  return {view, side, start, end, selected_text: selected.map(part => part.row.text.slice(part.from, part.to)).join('\n')};
}

function updateSelection() {
  if (feedbackDisabled) return;
  const previous = selection?.view;
  const attempt = pressedSelection ?? selectedCode();
  const feedback = attempt?.message ? attempt : null;
  const oldHint = selectionFeedback?.view.selectionHint;
  const newHint = feedback?.view.selectionHint;
  if (oldHint && oldHint !== newHint) oldHint.textContent = '';
  if (newHint && newHint.textContent !== feedback.message) newHint.textContent = feedback.message;
  selectionFeedback = feedback;
  selection = feedback ? null : attempt;
  if (previous && previous !== selection?.view) {
    previous.addComment.disabled = true;
    if (dragging?.view !== previous) delete previous.diff.dataset.selecting;
  }
  if (selection) {
    selection.view.addComment.disabled = !commentActionAvailable(selection.view);
    selection.view.diff.dataset.selecting = layout === 'split' ? selection.side : 'both';
  }
}

function sourcePoint(target, point) {
  const code = target.view.sourceAt(target.side, point.row)?.code;
  if (!code) return null;
  const walker = document.createTreeWalker(code, NodeFilter.SHOW_TEXT);
  let offset = point.column - 1;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (offset <= node.length) return [node, offset];
    offset -= node.length;
  }
  return [code, 0];
}

function highlight(target) {
  if (!CSS.highlights) return;
  CSS.highlights.delete('review-comment');
  if (!target?.side) return;
  const start = sourcePoint(target, target.start);
  const end = sourcePoint(target, target.end);
  if (!start || !end) return;
  if (target.start.row === target.end.row && target.start.column === target.end.column) end[1] = 1;
  const range = document.createRange();
  range.setStart(...start);
  range.setEnd(...end);
  const fragments = target.view.sources.filter(entry => (entry.side === target.side || entry.side === 'both') && range.intersectsNode(entry.code)).map(({code}) => {
    const fragment = document.createRange();
    fragment.selectNodeContents(code);
    if (code.contains(range.startContainer)) fragment.setStart(...start);
    if (code.contains(range.endContainer)) fragment.setEnd(...end);
    return fragment;
  });
  CSS.highlights.set('review-comment', new Highlight(...fragments));
}

function updateLayout() {
  const next = layoutOverride ?? (narrow.matches ? 'unified' : 'split');
  if (editing || layout === next) return;
  layout = next;
  layoutSelect.value = layout;
  clearSelection();
  highlight(null);
  views.forEach(view => { if (view.shown) view.render(); });
}

function revealCommentEditor() {
  if (!editing) return;
  const viewport = window.visualViewport;
  const offset = viewport?.offsetTop ?? 0;
  const height = viewport?.height ?? innerHeight;
  // Reserve scroll room for the keyboard independently of visual viewport pans.
  const covered = viewport?.scale === 1 ? Math.max(0, innerHeight - height) : 0;
  const inset = covered ? `${covered}px` : '';
  const style = document.body.style;
  if (style.getPropertyValue('--editor-bottom-inset') !== inset) {
    style.setProperty('--editor-bottom-inset', inset);
  }
  if (document.activeElement !== commentBody) return;
  // Both the editor rect and these visible bounds are layout-viewport relative.
  const fileHeadingHeight = narrow.matches || !editing.view ? 0 : editing.view.panel.firstElementChild.offsetHeight;
  const top = Math.max(offset, masthead.getBoundingClientRect().bottom + fileHeadingHeight) + 8;
  const bottom = offset + height - 8;
  const form = editor.getBoundingClientRect();
  const field = form.height <= bottom - top ? form : commentBody.getBoundingClientRect();
  if (field.top < top) window.scrollBy(0, field.top - top);
  else if (field.bottom > bottom) window.scrollBy(0, Math.min(field.bottom - bottom, field.top - top));
}

function scheduleEditorReveal() {
  if (!editing || editorRevealFrame !== null) return;
  editorRevealFrame = requestAnimationFrame(() => {
    editorRevealFrame = null;
    revealCommentEditor();
  });
}

function focusEditor() {
  commentBody.focus({preventScroll: true});
  scheduleEditorReveal();
}

function openEditor(target, body = target.body ?? '') {
  if (feedbackDisabled || savingComment || submitting || target.view?.savingMark || deletingComments.has(target.id)) return;
  if (editing) {
    focusEditor();
    return;
  }
  editing = target;
  target.view?.setExpanded(true);
  clearSelection();
  highlight(target);
  byId('editor-title').textContent = target.id ? 'Edit comment'
    : target.side ? 'Comment on code' : target.view ? 'Comment on file' : 'General comment';
  byId('anchor').textContent = target.side ? locationLabel(target)
    : target.view ? target.view.file.path : 'Applies to the whole review';
  byId('quote').hidden = !target.selected_text;
  byId('quote').textContent = target.selected_text ?? '';
  commentBody.value = body;
  byId('delete-comment').hidden = !target.id;
  showError(null, byId('editor-error'));
  updateReviewActions();
  if (target.view) target.view.renderThreads();
  else renderGeneralComments();
  editor.hidden = false;
  focusEditor();
}

function closeEditor() {
  const view = editing.view;
  editing = null;
  editor.hidden = true;
  document.body.style.removeProperty('--editor-bottom-inset');
  highlight(null);
  if (view) view.renderThreads();
  else renderGeneralComments();
  updateReviewActions();
  updateLayout();
}

function endDrag(event) {
  if (pressedSelection && (event.type === 'pointercancel' || !pressedSelection.view.addComment.contains(event.target))) {
    pressedSelection = null;
    updateSelection();
  }
  if (dragging) {
    const view = dragging.view;
    dragging = null;
    updateSelection();
    if (selection?.view !== view) delete view.diff.dataset.selecting;
  }
}

document.addEventListener('pointerup', endDrag, true);
document.addEventListener('pointercancel', endDrag, true);
window.addEventListener('blur', () => {
  if (dragging) {
    delete dragging.view.diff.dataset.selecting;
    dragging = null;
  }
});
document.addEventListener('selectionchange', updateSelection);
layoutSelect.addEventListener('change', () => { layoutOverride = layoutSelect.value; updateLayout(); });
narrow.addEventListener('change', updateLayout);
window.visualViewport?.addEventListener('resize', scheduleEditorReveal);
commentBody.addEventListener('focus', scheduleEditorReveal);
byId('cancel-comment').addEventListener('click', closeEditor);
editor.addEventListener('keydown', event => {
  if (event.target === commentBody && event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    if (!event.repeat && !savingComment) byId('comment-form').requestSubmit(byId('save-comment'));
    return;
  }
  const unchanged = commentBody.value === (editing?.body ?? '');
  if (event.key === 'Escape' && !savingComment && unchanged) {
    event.preventDefault();
    closeEditor();
  }
});

async function deleteComment(target) {
  await request('delete', {id: target.id});
  replaceComment(target.id, null);
  if (target.view) target.view.updateCommentCount();
  else updateGeneralCommentCount();
}

async function deleteSavedComment(target) {
  if (!commentActionAvailable(target.view, target.id)) return;
  deletingComments.add(target.id);
  updateReviewActions();
  showError(null);
  try {
    await deleteComment(target);
    if (!editing) highlight(null);
  } catch (error) {
    showError(error);
  } finally {
    deletingComments.delete(target.id);
    if (target.view) target.view.renderThreads();
    else renderGeneralComments();
    if (editing && editing.view === target.view) focusEditor();
    updateReviewActions();
  }
}

async function deleteEditingComment() {
  if (savingComment || !editing) return;
  savingComment = true;
  updateReviewActions();
  showError(null, byId('editor-error'));
  const buttons = [...byId('comment-form').querySelectorAll('button')];
  buttons.forEach(button => { button.disabled = true; });
  try {
    await deleteComment(editing);
    closeEditor();
  } catch (error) {
    showError(error, byId('editor-error'));
  } finally {
    savingComment = false;
    buttons.forEach(button => { button.disabled = false; });
    updateReviewActions();
  }
}

function replaceComment(id, comment) {
  const index = comments.findIndex(item => item.id === id);
  if (index === -1 && comment) comments.push(comment);
  else if (index !== -1) comments.splice(index, 1, ...(comment ? [comment] : []));
  updateReviewCommentTotal();
}

async function saveComment() {
  if (savingComment || !editing) return;
  const target = editing;
  const {id, view, side, start, end, selected_text} = target;
  const draft = commentBody.value;
  const body = draft.trim();
  if (!body) {
    showError(new Error('Enter a comment'), byId('editor-error'));
    return;
  }
  const previous = comments.find(item => item.id === id);
  const pending = id ?? 'pending';
  const file = view ? String(view.index) : null;
  savingComment = true;
  replaceComment(pending, view
    ? {id: pending, file, side, start, end, selected_text, body, pending: true}
    : {id: pending, scope: 'general', path: null, body, pending: true});
  if (view) view.updateCommentCount();
  else updateGeneralCommentCount();
  closeEditor();
  let failure;
  try {
    const position = ({row, column}) => ({row, column});
    const payload = view
      ? {id, file, selection: side ? {side, start: position(start), end: position(end)} : null, body}
      : {id, scope: 'general', body};
    const saved = await request('comment', payload);
    replaceComment(pending, saved);
  } catch (error) {
    replaceComment(pending, previous);
    failure = error;
  } finally {
    savingComment = false;
    if (view) {
      view.updateCommentCount();
      view.renderThreads();
    } else {
      updateGeneralCommentCount();
      renderGeneralComments();
    }
    updateReviewActions();
    updateSelection();
  }
  if (failure) {
    openEditor(target, draft);
    showError(failure, byId('editor-error'));
  }
}

addGeneralComment.addEventListener('click', () => openEditor({view: null}));
byId('comment-form').addEventListener('submit', event => { event.preventDefault(); saveComment(); });
byId('delete-comment').addEventListener('click', deleteEditingComment);

function updateSubmitDialog() {
  const hasFeedback = comments.length > 0 || Boolean(reviewSummary.value.trim());
  const hint = byId('submit-hint');
  hint.textContent = hasFeedback ? '' : 'Add a review summary or at least one comment to request changes.';
  hint.hidden = hasFeedback;
  reviewSummary.disabled = submitting;
  byId('cancel-submit').disabled = submitting;
  byId('request-changes').disabled = submitting || !hasFeedback;
  byId('approve-review').disabled = submitting;
}

function openSubmitDialog() {
  if (feedbackDisabled || byId('submit-review').disabled || submitDialog.open) return;
  if (fileReviewActionsOpen()) dismissFileReviewActions();
  const reviewedCount = views.filter(view => view.file.reviewed).length;
  const commentSummary = countLabel(comments.length, 'comment');
  byId('submit-status').textContent = views.length
    ? `${reviewedCount} / ${views.length} reviewed · ${commentSummary}`
    : commentSummary;
  showError(null, byId('submit-error'));
  updateSubmitDialog();
  submitDialog.showModal();
  if (narrow.matches) submitDialog.focus({preventScroll: true});
  else reviewSummary.focus();
}

async function submitReview(approved) {
  if (submitting) return;
  const summary = reviewSummary.value.trim() || null;
  if (!approved && !summary && comments.length === 0) {
    updateSubmitDialog();
    return;
  }
  const workspace = byId('workspace');
  submitting = true;
  workspace.inert = true;
  updateReviewActions();
  updateSubmitDialog();
  showError(null);
  showError(null, byId('submit-error'));
  try {
    await request('submit', {approved, summary});
    workspace.hidden = true;
    byId('review-expiry').hidden = true;
    byId('review-actions').hidden = true;
    const completion = byId('completion');
    completion.hidden = false;
    completion.textContent = approved
      ? 'Review approved and submitted.'
      : 'Changes requested and submitted.';
    if (returnUrl) {
      const link = document.createElement('a');
      link.href = returnUrl;
      link.textContent = 'Return';
      completion.append(' ', link);
    } else {
      completion.append(' You can close this tab.');
    }
    if (submitDialog.open) submitDialog.close();
  } catch (error) {
    submitting = false;
    workspace.inert = false;
    updateReviewActions();
    updateSubmitDialog();
    if (submitDialog.open) {
      showError(error, byId('submit-error'));
      byId(approved ? 'approve-review' : 'request-changes').focus({preventScroll: true});
    } else {
      showError(error);
    }
  }
}

byId('submit-review').addEventListener('click', openSubmitDialog);
reviewSummary.addEventListener('input', updateSubmitDialog);
byId('cancel-submit').addEventListener('click', () => { if (!submitting) submitDialog.close(); });
byId('request-changes').addEventListener('click', () => submitReview(false));
byId('approve-review').addEventListener('click', () => submitReview(true));
submitDialog.addEventListener('cancel', event => { if (submitting) event.preventDefault(); });
submitDialog.addEventListener('close', () => {
  if (!byId('workspace').hidden) byId('submit-review').focus({preventScroll: true});
});

function showExpiryNotice(expiresAt) {
  const date = new Date(expiresAt);
  const remaining = date.getTime() - Date.now();
  const notice = byId('review-expiry');
  if (!expiresAt || !Number.isFinite(remaining)) return;
  setTimeout(() => {
    if (byId('workspace').hidden) return;
    const time = date.toLocaleTimeString(undefined, {hour: 'numeric', minute: '2-digit'});
    notice.textContent = feedbackDisabled
      ? `Diff view closes at ${time}.`
      : `Review closes at ${time}. Submit before then to send your comments.`;
    notice.hidden = false;
  }, Math.max(0, remaining - 15 * 60_000));
  setTimeout(() => {
    if (!byId('workspace').hidden) {
      notice.textContent = feedbackDisabled
        ? 'This diff view expired.'
        : 'This review expired. Saved comments can be recovered.';
      notice.hidden = false;
    }
  }, Math.max(0, remaining));
}

function revisionLabel(value) {
  const label = element('span', 'revision');
  if (/^(?:[\da-f]{40}|[\da-f]{64})$/i.test(value)) {
    label.title = value;
    label.append(value.slice(0, 8), element('span', 'revision-tail', value.slice(8)));
  } else label.textContent = value;
  return label;
}

function initialize() {
  const result = JSON.parse(byId('review-snapshot').textContent);
  const progress = JSON.parse(byId('review-state').textContent);
  returnUrl = progress.return_url || null;
  readOnly = Boolean(progress.read_only);
  feedbackDisabled = readOnly || Boolean(progress.marks_only);
  document.body.classList.toggle('no-feedback', feedbackDisabled);
  document.body.classList.toggle('read-only', readOnly);
  if (feedbackDisabled) {
    document.title = 'Diff view';
    const heading = document.querySelector('.review-title h1');
    if (heading) {
      heading.textContent = 'Diff view';
      if (readOnly) heading.after(element('span', 'readonly-badge', 'Read-only'));
    }
    if (returnUrl) {
      const link = element('a', 'return-link', '← Return');
      link.href = returnUrl;
      byId('review-actions').prepend(link);
    }
    if (readOnly) byId('bulk-options').hidden = false;
    byId('bulk-filter').placeholder = 'Filter changed files…';
  }
  result.files.forEach((file, index) => { file.reviewed = progress.reviewed[index]; });
  comments = progress.comments;
  updateReviewCommentTotal();
  updateGeneralCommentCount();
  renderGeneralComments();
  const {repo, base, head, merge_base, patch, checkout_branch} = result.comparison;
  byId('source-name').textContent = (patch ?? repo).split('/').pop();
  if (repo) {
    const comparison = byId('comparison');
    comparison.append(merge_base ? 'merge base with ' : '', revisionLabel(base), ' → ', revisionLabel(head ?? 'working tree'));
    comparison.hidden = false;
    const path = byId('checkout-path');
    path.textContent = repo;
    path.hidden = false;
    const branch = byId('checkout-branch');
    branch.textContent = checkout_branch ?? 'Detached HEAD';
    branch.title = checkout_branch ? `Branch ${checkout_branch}` : 'Detached HEAD';
    branch.hidden = false;
  }
  const totals = {additions: 0, deletions: 0};
  for (const file of result.files) {
    totals.additions += file.additions;
    totals.deletions += file.deletions;
  }
  byId('review-totals').append(lineStats(totals));
  layoutSelect.value = layout;
  byId('layout-control').hidden = result.files.length === 0;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const view = views[Number(entry.target.dataset.index)];
      if (!view.body.hidden) view.show();
      observer.unobserve(entry.target);
    }
  }, {rootMargin: '240px 0px'});
  for (const [index, file] of result.files.entries()) {
    const view = new FileView(file, index);
    views.push(view);
    byId('diffs').append(view.panel);
    observer.observe(view.panel);
  }
  renderFileList();
  const workspace = byId('workspace');
  workspace.hidden = false;
  const updateMasthead = () => document.documentElement.style.setProperty('--masthead-height', `${masthead.offsetHeight}px`);
  updateMasthead();
  new ResizeObserver(updateMasthead).observe(masthead);
  setupSidebar();
  byId('empty').hidden = Boolean(views.length);
  updateProgress();
  updateReviewActions();
  showExpiryNotice(progress.expires_at);
}

try {
  initialize();
} catch (error) {
  showError(error);
}
