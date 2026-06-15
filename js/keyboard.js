/**
 * KeyboardManager — Global keyboard shortcut handler
 */
class KeyboardManager {
  constructor() {
    this.shortcuts = new Map();
    this.sequenceBuffer = '';
    this.sequenceTimeout = null;
    this.enabled = true;

    // Two-key sequences
    this.sequences = {
      'gt': () => window.app && app.navigateTo('today'),
      'gu': () => window.app && app.navigateTo('upcoming'),
      'gi': () => window.app && app.navigateTo('inbox'),
      'vl': () => window.app && app.switchViewType('list'),
      'vb': () => window.app && app.switchViewType('board'),
      'vc': () => window.app && app.switchViewType('calendar'),
    };
  }

  /* =====================================================
     Initialization
  ===================================================== */

  init() {
    document.addEventListener('keydown', (e) => this._onKeydown(e));

    // Register single-key shortcuts
    this.register('?', () => window.app && app.toggleShortcuts());
    this.register('q', () => window.app && app.openQuickAdd());
    this.register('Escape', () => this._handleEscape());
    this.register('ArrowUp', () => viewManager.navigateTask(-1));
    this.register('ArrowDown', () => viewManager.navigateTask(1));
    this.register('Space', () => this._handleSpace(), { preventDefault: true });
    this.register('e', () => this._handleEditKey());
    this.register('d', () => this._handleDateKey());
    this.register('Delete', () => this._handleDeleteKey());
    this.register('Backspace', () => this._handleDeleteKey());

    // Priority keys
    ['1','2','3','4'].forEach(n => {
      this.register(n, () => this._handlePriorityKey(parseInt(n)));
    });
  }

  /* =====================================================
     Registration
  ===================================================== */

  /**
   * Register a keyboard shortcut
   * @param {string} key - Key or combo (e.g. "q", "Cmd+K")
   * @param {Function} handler
   * @param {object} [options]
   */
  register(key, handler, options = {}) {
    this.shortcuts.set(key, { handler, options });
  }

  /* =====================================================
     Key Handler
  ===================================================== */

  _onKeydown(e) {
    if (!this.enabled) return;

    // Don't fire when user is typing in an input
    const tag = document.activeElement?.tagName?.toLowerCase();
    const isInput = ['input', 'textarea', 'select'].includes(tag) ||
                    document.activeElement?.isContentEditable;

    // Always allow Escape
    if (e.key === 'Escape') {
      this._handleEscape();
      return;
    }

    // Cmd/Ctrl combos — always fire regardless of input focus
    if (e.metaKey || e.ctrlKey) {
      if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        if (window.app) app.toggleCommandPalette();
        return;
      }
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        if (window.app) app.openQuickAdd();
        return;
      }
      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        if (window.app) app.undoLast();
        return;
      }
    }

    // Don't handle other shortcuts when focused in an input
    if (isInput) return;

    // Check two-key sequences
    this.sequenceBuffer += e.key.toLowerCase();
    clearTimeout(this.sequenceTimeout);
    this.sequenceTimeout = setTimeout(() => { this.sequenceBuffer = ''; }, 800);

    if (this.sequenceBuffer.length >= 2) {
      const seq = this.sequenceBuffer.slice(-2);
      if (this.sequences[seq]) {
        e.preventDefault();
        this.sequences[seq]();
        this.sequenceBuffer = '';
        return;
      }
    }

    // Single key shortcuts
    const shortcut = this.shortcuts.get(e.key);
    if (shortcut) {
      if (shortcut.options.preventDefault) e.preventDefault();
      shortcut.handler(e);
    }
  }

  /* =====================================================
     Shortcut Handlers
  ===================================================== */

  _handleEscape() {
    // Close modals in priority order
    const modals = [
      'shortcuts-overlay',
      'command-palette-overlay',
      'quick-add-overlay',
      'add-project-overlay',
    ];

    for (const id of modals) {
      const el = document.getElementById(id);
      if (el && el.classList.contains('open')) {
        el.classList.remove('open');
        return;
      }
    }

    // Close task panel
    const panel = document.getElementById('task-panel');
    if (panel && panel.classList.contains('open')) {
      panel.classList.remove('open');
      viewManager.setFocusedTask(null);
      return;
    }

    // Deselect task
    if (viewManager.focusedTaskId) {
      viewManager.setFocusedTask(null);
    }
  }

  _handleSpace() {
    const taskId = viewManager.focusedTaskId;
    if (!taskId) return;
    if (window.app) app.completeTask(taskId);
  }

  _handleEditKey() {
    const taskId = viewManager.focusedTaskId;
    if (!taskId) return;
    const row = document.querySelector(`.task-row[data-task-id="${taskId}"]`);
    if (!row) return;
    const titleEl = row.querySelector('.task-title');
    if (!titleEl) return;

    // Make title inline-editable
    const currentText = titleEl.textContent.trim();
    const input = document.createElement('input');
    input.type = 'text';
    input.value = currentText;
    input.className = 'task-title editing';
    titleEl.replaceWith(input);
    input.focus();
    input.select();

    this.enabled = false;

    const finish = () => {
      this.enabled = true;
      const newTitle = input.value.trim() || currentText;
      taskManager.update(taskId, { title: newTitle });
      const span = document.createElement('div');
      span.className = 'task-title';
      span.textContent = newTitle;
      input.replaceWith(span);
    };

    input.addEventListener('blur', finish);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') {
        input.value = currentText;
        input.blur();
      }
    });
  }

  _handleDateKey() {
    const taskId = viewManager.focusedTaskId;
    if (!taskId) return;
    // For now, open a small date input prompt
    const task = taskManager.getById(taskId);
    if (!task) return;
    const dateStr = prompt('Set due date (e.g. "tomorrow", "jan 15", "next monday"):');
    if (dateStr) {
      const parsed = nlpParser.parse(dateStr);
      if (parsed.dueDate) {
        taskManager.update(taskId, { dueDate: parsed.dueDate.toISOString() });
        if (window.app) app.onTaskUpdated(taskId);
      }
    }
  }

  _handleDeleteKey() {
    const taskId = viewManager.focusedTaskId;
    if (!taskId) return;
    if (window.app) app.deleteTask(taskId);
    viewManager.setFocusedTask(null);
  }

  _handlePriorityKey(priority) {
    const taskId = viewManager.focusedTaskId;
    if (!taskId) return;
    taskManager.update(taskId, { priority });
    if (window.app) app.onTaskUpdated(taskId);
    if (window.app) app.showToast(`Priority set to P${priority}`, 'info');
  }

  /* =====================================================
     State
  ===================================================== */

  /**
   * Temporarily disable shortcuts (e.g. while typing in modals)
   * @param {boolean} disabled
   */
  setDisabled(disabled) {
    this.enabled = !disabled;
  }
}

// Singleton
const keyboard = new KeyboardManager();
