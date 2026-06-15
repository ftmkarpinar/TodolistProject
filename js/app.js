/**
 * App — Main application controller
 * Orchestrates all managers and wires up the UI
 */
class App {
  constructor() {
    this._undoStack = [];
    this._activeProject = null;
    this._qaSelectedProject = null;
    this._qaSelectedDate = null;
    this._qaPriority = 4;
  }

  /* =====================================================
     Initialization
  ===================================================== */

  init() {
    // Seed sample data on first launch
    if (!storage.has(storage.keys.initialized)) {
      this._initSampleData();
      storage.save(storage.keys.initialized, true);
    }

    // Initialize shader background (dark mode only)
    if (window.shaderBackground) {
      window.shaderBackground.init();
      const currentTheme = document.documentElement.getAttribute('data-theme');
      window.shaderBackground.setVisible(currentTheme !== 'light');
    }

    // Initialize sub-systems
    gamification.init();
    pomodoro.init();
    keyboard.init();
    dragDrop.init();

    // Render sidebar
    viewManager.renderSidebar();

    // Navigate to inbox on start
    this.navigateTo('inbox');
    viewManager.switchViewType('list');

    // Wire up all event listeners
    this._bindSidebar();
    this._bindViewSwitcher();
    this._bindQuickAdd();
    this._bindCommandPalette();
    this._bindTaskEvents();
    this._bindProjectModal();
    this._bindThemeToggle();
    this._bindTaskPanel();
    this._bindCalendarNav();
    this._bindPomodoro();
    this._bindMiscUI();

    // Disable keyboard shortcuts when modals are open
    this._watchInputFocus();
  }

  /* =====================================================
     Sample Data
  ===================================================== */

  _initSampleData() {
    // Projects
    const work = taskManager.createProject({ name: 'Work', color: '#7c3aed', icon: 'briefcase' });
    const personal = taskManager.createProject({ name: 'Personal', color: '#22c55e', icon: 'home' });
    const learning = taskManager.createProject({ name: 'Learning', color: '#3b82f6', icon: 'book' });

    const today = new Date();
    const d = (days) => {
      const date = new Date(today);
      date.setDate(date.getDate() + days);
      return date.toISOString();
    };

    // Labels
    const urgent = taskManager.createLabel({ name: 'urgent', color: '#ef4444' });
    const review = taskManager.createLabel({ name: 'review', color: '#3b82f6' });
    const health = taskManager.createLabel({ name: 'health', color: '#22c55e' });

    // Tasks
    taskManager.create({ title: 'Prepare quarterly report', priority: 1, dueDate: d(1), projectId: work.id, labels: ['urgent'] });
    taskManager.create({ title: 'Review pull requests', priority: 2, dueDate: d(0), projectId: work.id, status: 'in-progress', labels: ['review'] });
    taskManager.create({ title: 'Buy groceries', priority: 3, dueDate: d(0), projectId: personal.id });
    taskManager.create({ title: 'Call dentist for appointment', priority: 2, dueDate: d(3), projectId: personal.id });
    taskManager.create({ title: "Read 'Deep Work' chapter 3", priority: 3, dueDate: d(5), projectId: learning.id });
    taskManager.create({ title: 'Complete React tutorial', priority: 2, dueDate: d(7), projectId: learning.id });
    taskManager.create({ title: 'Team sync meeting prep', priority: 1, dueDate: d(0), projectId: work.id });
    taskManager.create({ title: 'Update LinkedIn profile', priority: 4, dueDate: null, projectId: personal.id });
    taskManager.create({ title: 'Morning workout', priority: 3, dueDate: d(0), projectId: personal.id, recurrence: { value: 'daily', label: 'Every day' }, labels: ['health'] });
    taskManager.create({ title: 'Code review session', priority: 2, dueDate: d(1), projectId: work.id });
  }

  /* =====================================================
     Navigation
  ===================================================== */

  /**
   * Navigate to a named view (inbox, today, upcoming, overdue, project-*)
   * @param {string} view
   */
  navigateTo(view) {
    viewManager.switchView(view);
    // On mobile, close sidebar after navigation
    if (window.innerWidth <= 900) {
      document.getElementById('sidebar')?.classList.remove('mobile-open');
    }
  }

  /* =====================================================
     View Type Switching
  ===================================================== */

  switchViewType(type) {
    viewManager.switchViewType(type);
  }

  /* =====================================================
     Task Operations
  ===================================================== */

  /**
   * Complete a task (with animation and karma)
   * @param {string} taskId
   * @param {boolean} [silent] - skip animation
   */
  completeTask(taskId, silent = false) {
    const task = taskManager.getById(taskId);
    if (!task) return;

    if (task.status === 'done') {
      // Reopen
      taskManager.uncomplete(taskId);
      viewManager.refresh();
      this.showToast('Task reopened', 'info');
      return;
    }

    const doComplete = () => {
      taskManager.complete(taskId);
      // Award karma
      const row = document.querySelector(`.task-row[data-task-id="${taskId}"]`);
      let x, y;
      if (row) {
        const rect = row.getBoundingClientRect();
        x = rect.left + rect.width / 2;
        y = rect.top;
      }
      gamification.awardPoints(task.priority, { x, y });

      // Undo stack
      this._undoStack.push({
        type: 'complete',
        task: { ...task },
        fn: () => { taskManager.uncomplete(taskId); viewManager.refresh(); }
      });

      // Handle recurrence
      if (task.recurrence) {
        this._scheduleRecurringTask(task);
      }

      viewManager.refresh();
      viewManager.renderSidebar();

      this.showToast(
        `"${this._truncate(task.title)}" completed!`,
        'success',
        () => this._undoStack.pop()?.fn()
      );
    };

    if (silent) {
      doComplete();
    } else {
      viewManager.animateComplete(taskId, doComplete);
    }
  }

  /**
   * Delete a task
   * @param {string} taskId
   */
  deleteTask(taskId) {
    const task = taskManager.getById(taskId);
    if (!task) return;

    const deleted = taskManager.delete(taskId);

    // Undo stack
    this._undoStack.push({
      type: 'delete',
      task: { ...deleted },
      fn: () => {
        taskManager.tasks.push(deleted);
        taskManager._saveTasks();
        viewManager.refresh();
        viewManager.renderSidebar();
      }
    });

    if (viewManager.focusedTaskId === taskId) {
      viewManager.setFocusedTask(null);
    }

    viewManager.refresh();
    viewManager.renderSidebar();

    this.showToast(
      `"${this._truncate(deleted.title)}" deleted`,
      'error',
      () => {
        const entry = this._undoStack.find(e => e.task.id === taskId);
        if (entry) entry.fn();
      }
    );
  }

  /**
   * Called whenever a task is updated externally
   * @param {string} taskId
   */
  onTaskUpdated(taskId) {
    viewManager.refresh();
    viewManager.renderSidebar();
    // Re-render panel if open
    const panel = document.getElementById('task-panel');
    if (panel && panel.classList.contains('open')) {
      const task = taskManager.getById(taskId);
      if (task) viewManager.renderTaskPanel(task);
    }
  }

  /**
   * Open task detail panel
   * @param {object} task
   */
  openTaskPanel(task) {
    viewManager.renderTaskPanel(task);
    viewManager.setFocusedTask(task.id);
  }

  /**
   * Undo last action
   */
  undoLast() {
    const entry = this._undoStack.pop();
    if (!entry) { this.showToast('Nothing to undo', 'info'); return; }
    entry.fn();
    this.showToast('Action undone', 'info');
  }

  /**
   * Create recurring task (next occurrence)
   * @param {object} task
   */
  _scheduleRecurringTask(task) {
    if (!task.recurrence || !task.dueDate) return;
    const due = new Date(task.dueDate);
    const next = new Date(due);

    const rec = task.recurrence.value;
    if (rec === 'daily') next.setDate(next.getDate() + 1);
    else if (rec === 'weekly') next.setDate(next.getDate() + 7);
    else if (rec === 'monthly') next.setMonth(next.getMonth() + 1);
    else if (rec.startsWith('weekly-')) next.setDate(next.getDate() + 7);

    taskManager.create({
      ...task,
      id: undefined,
      status: 'todo',
      completedAt: null,
      createdAt: new Date().toISOString(),
      dueDate: next.toISOString()
    });
  }

  /* =====================================================
     Quick Add
  ===================================================== */

  openQuickAdd() {
    const overlay = document.getElementById('quick-add-overlay');
    const input = document.getElementById('quick-add-input');
    if (!overlay) return;

    overlay.classList.add('open');
    setTimeout(() => input?.focus(), 50);

    // Reset state
    this._qaSelectedProject = null;
    this._qaSelectedDate = null;
    this._qaPriority = 4;
    if (input) input.value = '';
    this._updateQAChips({ title: '', dueDate: null, priority: 4, project: null, labels: [], recurrence: null });
    this._updateQAFooter(null);

    // Set project if in a project view
    if (viewManager.currentView.startsWith('project-')) {
      const pid = viewManager.currentView.replace('project-', '');
      this._qaSelectedProject = taskManager.getProjectById(pid);
    }
  }

  _closeQuickAdd() {
    const overlay = document.getElementById('quick-add-overlay');
    if (overlay) overlay.classList.remove('open');
  }

  _submitQuickAdd() {
    const input = document.getElementById('quick-add-input');
    if (!input || !input.value.trim()) { this._closeQuickAdd(); return; }

    const parsed = nlpParser.parse(input.value.trim());
    if (!parsed.title) { this._closeQuickAdd(); return; }

    // Resolve project
    let projectId = this._qaSelectedProject?.id || null;
    if (!projectId && parsed.project) {
      // Find or create project
      const existing = taskManager.getAllProjects().find(p => p.name.toLowerCase() === parsed.project.toLowerCase());
      projectId = existing ? existing.id : taskManager.createProject({ name: parsed.project, color: '#7c3aed' }).id;
    }

    // Resolve labels
    parsed.labels.forEach(name => {
      if (!taskManager.getLabelByName(name)) {
        const colors = ['#ef4444','#3b82f6','#22c55e','#f97316','#eab308','#ec4899'];
        taskManager.createLabel({ name, color: colors[Math.floor(Math.random() * colors.length)] });
      }
    });

    const task = taskManager.create({
      title: parsed.title,
      priority: this._qaPriority !== 4 ? this._qaPriority : (parsed.priority || 4),
      dueDate: this._qaSelectedDate || (parsed.dueDate ? parsed.dueDate.toISOString() : null),
      projectId,
      labels: parsed.labels,
      recurrence: parsed.recurrence
    });

    this._closeQuickAdd();
    viewManager.refresh();
    viewManager.renderSidebar();

    this.showToast(`Task added: "${this._truncate(task.title)}"`, 'success');
  }

  _updateQAChips(parsed) {
    const chips = nlpParser.getChips(parsed);
    const container = document.getElementById('quick-add-chips');
    if (!container) return;
    container.innerHTML = chips.map(c => `
      <span class="nlp-chip nlp-chip--${c.type}">
        ${c.label}
      </span>
    `).join('');
  }

  _updateQAFooter(parsed) {
    const projectLabel = document.getElementById('qa-project-label');
    const dateLabel = document.getElementById('qa-date-label');
    const priorityLabel = document.getElementById('qa-priority-label');

    if (projectLabel) {
      const proj = this._qaSelectedProject;
      projectLabel.textContent = proj ? proj.name : (parsed?.project ? parsed.project : 'Inbox');
    }
    if (dateLabel) {
      const date = this._qaSelectedDate || parsed?.dueDate;
      dateLabel.textContent = date ? nlpParser.formatDateLabel(new Date(date)) : 'Due date';
    }
    if (priorityLabel) {
      const p = this._qaPriority !== 4 ? this._qaPriority : parsed?.priority;
      priorityLabel.textContent = p && p < 4 ? `P${p}` : 'Priority';
    }
  }

  /* =====================================================
     Command Palette
  ===================================================== */

  toggleCommandPalette() {
    const overlay = document.getElementById('command-palette-overlay');
    if (!overlay) return;

    if (overlay.classList.contains('open')) {
      overlay.classList.remove('open');
    } else {
      overlay.classList.add('open');
      const input = document.getElementById('command-input');
      if (input) {
        input.value = '';
        input.focus();
        this._renderCommandResults('');
      }
    }
  }

  _renderCommandResults(query) {
    const container = document.getElementById('command-results');
    if (!container) return;

    const q = query.toLowerCase().trim();

    const actions = [
      { label: 'Add new task', shortcut: ['⌘', 'N'], icon: 'plus', action: () => this.openQuickAdd() },
      { label: 'Go to Inbox', shortcut: ['G', 'I'], icon: 'inbox', action: () => this.navigateTo('inbox') },
      { label: 'Go to Today', shortcut: ['G', 'T'], icon: 'today', action: () => this.navigateTo('today') },
      { label: 'Go to Upcoming', shortcut: ['G', 'U'], icon: 'upcoming', action: () => this.navigateTo('upcoming') },
      { label: 'List view', shortcut: ['V', 'L'], icon: 'list', action: () => this.switchViewType('list') },
      { label: 'Board view', shortcut: ['V', 'B'], icon: 'board', action: () => this.switchViewType('board') },
      { label: 'Calendar view', shortcut: ['V', 'C'], icon: 'calendar', action: () => this.switchViewType('calendar') },
      { label: 'Dashboard', shortcut: [], icon: 'dashboard', action: () => this.switchViewType('dashboard') },
      { label: 'Toggle theme', shortcut: [], icon: 'theme', action: () => this._toggleTheme() },
      { label: 'Show keyboard shortcuts', shortcut: ['?'], icon: 'keyboard', action: () => this.toggleShortcuts() },
      { label: 'New project', shortcut: [], icon: 'project', action: () => document.getElementById('add-project-overlay')?.classList.add('open') },
    ];

    // Add matching tasks
    const taskResults = q ? taskManager.search(q).slice(0, 5) : [];

    let filteredActions = q
      ? actions.filter(a => a.label.toLowerCase().includes(q))
      : actions;

    const iconSVGs = {
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      inbox: '<path d="M22 12h-6l-2 3H10l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.45-6.89A2 2 0 0016.76 4H7.24a2 2 0 00-1.79 1.11z"/>',
      today: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      upcoming: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
      list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/>',
      board: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
      calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      dashboard: '<path d="M3 3h7v7H3z"/><path d="M14 3h7v7h-7z"/><path d="M14 14h7v7h-7z"/><path d="M3 14h7v7H3z"/>',
      theme: '<circle cx="12" cy="12" r="3"/>',
      keyboard: '<rect x="2" y="4" width="20" height="16" rx="2" ry="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M8 12h.01M12 12h.01M16 12h.01M7 16h10"/>',
      project: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
      task: '<polyline points="20 6 9 17 4 12"/>',
    };

    let html = '';

    if (taskResults.length > 0 && q) {
      html += `<div class="command-group-label">Tasks</div>`;
      html += taskResults.map((task, i) => `
        <div class="command-item" data-action-index="task-${i}" data-task-id="${task.id}">
          <div class="command-item-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${iconSVGs.task}</svg>
          </div>
          <span class="command-item-label">${this._escHtml(task.title)}</span>
        </div>
      `).join('');
    }

    if (filteredActions.length > 0) {
      html += `<div class="command-group-label">Actions</div>`;
      html += filteredActions.map((action, i) => `
        <div class="command-item" data-action-index="${i}">
          <div class="command-item-icon">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${iconSVGs[action.icon] || iconSVGs.task}</svg>
          </div>
          <span class="command-item-label">${action.label}</span>
          ${action.shortcut.length > 0 ? `<div class="command-item-shortcut">${action.shortcut.map(k => `<kbd>${k}</kbd>`).join('')}</div>` : ''}
        </div>
      `).join('');
    }

    if (!html) html = '<div class="command-group-label" style="padding:20px;text-align:center;">No results found</div>';
    container.innerHTML = html;

    // Bind action clicks
    container.querySelectorAll('.command-item').forEach((item, idx) => {
      item.addEventListener('click', () => {
        const taskId = item.dataset.taskId;
        if (taskId) {
          const task = taskManager.getById(taskId);
          if (task) this.openTaskPanel(task);
        } else {
          const actionIdx = parseInt(item.dataset.actionIndex);
          if (!isNaN(actionIdx) && filteredActions[actionIdx]) {
            filteredActions[actionIdx].action();
          }
        }
        document.getElementById('command-palette-overlay')?.classList.remove('open');
      });
    });
  }

  /* =====================================================
     Shortcuts Overlay
  ===================================================== */

  toggleShortcuts() {
    const overlay = document.getElementById('shortcuts-overlay');
    if (overlay) overlay.classList.toggle('open');
  }

  /* =====================================================
     Toast Notifications
  ===================================================== */

  /**
   * Show a toast notification
   * @param {string} message
   * @param {'success'|'error'|'info'|'warning'} type
   * @param {Function} [undoFn] - if provided, shows an "Undo" button
   */
  showToast(message, type = 'info', undoFn = null) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const icons = {
      success: '<polyline points="20 6 9 17 4 12"/>',
      error: '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
      info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
      warning: '<path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    toast.innerHTML = `
      <svg class="toast-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${icons[type] || icons.info}</svg>
      <span class="toast-message">${this._escHtml(message)}</span>
      ${undoFn ? `<button class="toast-undo">Undo</button>` : ''}
      <button class="toast-close">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    container.appendChild(toast);

    const remove = () => {
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 260);
    };

    // Auto-dismiss after 4s
    let timer = setTimeout(remove, 4000);

    // Close button
    toast.querySelector('.toast-close')?.addEventListener('click', () => {
      clearTimeout(timer);
      remove();
    });

    // Undo button
    if (undoFn) {
      toast.querySelector('.toast-undo')?.addEventListener('click', () => {
        clearTimeout(timer);
        undoFn();
        remove();
      });
    }

    // Pause on hover
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
    toast.addEventListener('mouseleave', () => { timer = setTimeout(remove, 2000); });
  }

  /* =====================================================
     Theme
  ===================================================== */

  _toggleTheme() {
    const html = document.documentElement;
    const isDark = html.getAttribute('data-theme') === 'dark';
    html.setAttribute('data-theme', isDark ? 'light' : 'dark');

    const settings = storage.load(storage.keys.settings, {});
    settings.theme = isDark ? 'light' : 'dark';
    storage.save(storage.keys.settings, settings);

    // Update icons
    document.getElementById('theme-icon-dark').style.display = isDark ? 'none' : 'block';
    document.getElementById('theme-icon-light').style.display = isDark ? 'block' : 'none';

    // Shader background: only active in dark mode
    if (window.shaderBackground) {
      window.shaderBackground.setVisible(!isDark);
    }
  }

  _loadTheme() {
    const settings = storage.load(storage.keys.settings, {});
    if (settings.theme) {
      document.documentElement.setAttribute('data-theme', settings.theme);
      if (settings.theme === 'light') {
        document.getElementById('theme-icon-dark').style.display = 'none';
        document.getElementById('theme-icon-light').style.display = 'block';
      }
    }
  }

  /* =====================================================
     Event Binding
  ===================================================== */

  _bindSidebar() {
    // Navigation items (smart lists)
    document.querySelectorAll('.sidebar-item[data-view]').forEach(item => {
      item.querySelector('button')?.addEventListener('click', () => {
        this.navigateTo(item.dataset.view);
      });
    });

    // Sidebar collapse
    const collapseBtn = document.getElementById('sidebar-collapse-btn');
    const sidebar = document.getElementById('sidebar');
    collapseBtn?.addEventListener('click', () => {
      sidebar?.classList.toggle('collapsed');
    });

    // Mobile sidebar toggle
    document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
      sidebar?.classList.toggle('mobile-open');
    });

    // Search button → command palette
    document.getElementById('open-command-palette')?.addEventListener('click', () => {
      this.toggleCommandPalette();
    });

    // Add project
    document.getElementById('add-project-btn')?.addEventListener('click', () => {
      document.getElementById('add-project-overlay')?.classList.add('open');
    });
  }

  _bindViewSwitcher() {
    document.querySelectorAll('.view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.viewType;
        if (type) this.switchViewType(type);
      });
    });

    // Header quick add btn
    document.getElementById('quick-add-btn')?.addEventListener('click', () => this.openQuickAdd());
  }

  _bindQuickAdd() {
    const overlay = document.getElementById('quick-add-overlay');
    const input = document.getElementById('quick-add-input');
    const cancelBtn = document.getElementById('quick-add-cancel');
    const submitBtn = document.getElementById('quick-add-submit');

    // Close on overlay click
    overlay?.addEventListener('click', (e) => {
      if (e.target === overlay) this._closeQuickAdd();
    });

    // Cancel
    cancelBtn?.addEventListener('click', () => this._closeQuickAdd());

    // Submit
    submitBtn?.addEventListener('click', () => this._submitQuickAdd());

    // Enter to submit
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this._submitQuickAdd();
      if (e.key === 'Escape') this._closeQuickAdd();
    });

    // Live NLP parsing
    input?.addEventListener('input', () => {
      const parsed = nlpParser.parse(input.value);
      this._updateQAChips(parsed);
      this._updateQAFooter(parsed);
    });

    // Priority picker
    document.getElementById('qa-priority-btn')?.addEventListener('click', () => {
      const priorities = [1, 2, 3, 4];
      const idx = priorities.indexOf(this._qaPriority);
      this._qaPriority = priorities[(idx + 1) % priorities.length];
      const label = document.getElementById('qa-priority-label');
      if (label) label.textContent = `P${this._qaPriority}`;
      this._updateQAFooter(null);
    });

    // Project picker
    document.getElementById('qa-project-btn')?.addEventListener('click', () => {
      const projects = taskManager.getAllProjects();
      const current = this._qaSelectedProject;
      const idx = current ? projects.findIndex(p => p.id === current.id) : -1;
      this._qaSelectedProject = idx < projects.length - 1 ? projects[idx + 1] : null;
      this._updateQAFooter(null);
    });
  }

  _bindCommandPalette() {
    const overlay = document.getElementById('command-palette-overlay');
    const input = document.getElementById('command-input');

    overlay?.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.remove('open');
    });

    input?.addEventListener('input', () => {
      this._renderCommandResults(input.value);
    });

    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') overlay?.classList.remove('open');
      if (e.key === 'Enter') {
        const active = document.querySelector('.command-item.active, .command-item:first-child');
        if (active) active.click();
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = [...document.querySelectorAll('.command-item')];
        const activeIdx = items.findIndex(i => i.classList.contains('active'));
        items.forEach(i => i.classList.remove('active'));
        const nextIdx = e.key === 'ArrowDown'
          ? (activeIdx + 1) % items.length
          : (activeIdx - 1 + items.length) % items.length;
        items[nextIdx]?.classList.add('active');
        items[nextIdx]?.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  _bindTaskEvents() {
    // Event delegation on the app shell
    document.getElementById('app-shell')?.addEventListener('click', (e) => {
      // Task checkbox
      const checkbox = e.target.closest('[data-check]');
      if (checkbox) {
        e.stopPropagation();
        this.completeTask(checkbox.dataset.check);
        return;
      }

      // Task action buttons
      const actionBtn = e.target.closest('[data-action]');
      if (actionBtn) {
        e.stopPropagation();
        const taskId = actionBtn.dataset.taskId;
        const action = actionBtn.dataset.action;
        if (action === 'delete') this.deleteTask(taskId);
        else if (action === 'edit') {
          viewManager.setFocusedTask(taskId);
          keyboard._handleEditKey();
        } else if (action === 'focus-pomo') {
          const task = taskManager.getById(taskId);
          if (task) pomodoro.setFocusTask(taskId, task.title);
        }
        return;
      }

      // Task row click → open panel
      const taskRow = e.target.closest('.task-row[data-task-id]');
      if (taskRow) {
        const taskId = taskRow.dataset.taskId;
        viewManager.setFocusedTask(taskId);
        const task = taskManager.getById(taskId);
        if (task) this.openTaskPanel(task);
        return;
      }

      // Kanban card click → open panel
      const kanbanCard = e.target.closest('.kanban-card[data-task-id]');
      if (kanbanCard) {
        const taskId = kanbanCard.dataset.taskId;
        const task = taskManager.getById(taskId);
        if (task) this.openTaskPanel(task);
        return;
      }

      // Kanban add btn
      const kanbanAddBtn = e.target.closest('.kanban-add-btn');
      if (kanbanAddBtn) {
        this.openQuickAdd();
        return;
      }
    });
  }

  _bindProjectModal() {
    const overlay = document.getElementById('add-project-overlay');
    const cancelBtn = document.getElementById('cancel-add-project');
    const closeBtn = document.getElementById('close-add-project');
    const confirmBtn = document.getElementById('confirm-add-project');
    const nameInput = document.getElementById('new-project-name');
    let selectedColor = '#7c3aed';

    overlay?.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.remove('open');
    });

    cancelBtn?.addEventListener('click', () => overlay?.classList.remove('open'));
    closeBtn?.addEventListener('click', () => overlay?.classList.remove('open'));

    // Color swatches
    document.getElementById('color-swatches')?.addEventListener('click', (e) => {
      const swatch = e.target.closest('.color-swatch');
      if (swatch) {
        document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('active'));
        swatch.classList.add('active');
        selectedColor = swatch.dataset.color;
      }
    });

    confirmBtn?.addEventListener('click', () => {
      const name = nameInput?.value.trim();
      if (!name) return;
      taskManager.createProject({ name, color: selectedColor });
      viewManager.renderSidebar();
      overlay?.classList.remove('open');
      if (nameInput) nameInput.value = '';
      this.showToast(`Project "${name}" created`, 'success');
    });

    nameInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmBtn?.click();
      if (e.key === 'Escape') overlay?.classList.remove('open');
    });
  }

  _bindThemeToggle() {
    document.getElementById('theme-toggle-btn')?.addEventListener('click', () => this._toggleTheme());
    this._loadTheme();
  }

  _bindTaskPanel() {
    document.getElementById('close-task-panel')?.addEventListener('click', () => {
      document.getElementById('task-panel')?.classList.remove('open');
      viewManager.setFocusedTask(null);
    });

    document.getElementById('shortcuts-overlay')?.addEventListener('click', (e) => {
      if (e.target === document.getElementById('shortcuts-overlay')) {
        document.getElementById('shortcuts-overlay').classList.remove('open');
      }
    });
    document.getElementById('close-shortcuts')?.addEventListener('click', () => {
      document.getElementById('shortcuts-overlay')?.classList.remove('open');
    });
  }

  _bindCalendarNav() {
    document.getElementById('cal-prev')?.addEventListener('click', () => {
      viewManager.calendarDate.setMonth(viewManager.calendarDate.getMonth() - 1);
      viewManager.renderCalendarView();
    });
    document.getElementById('cal-next')?.addEventListener('click', () => {
      viewManager.calendarDate.setMonth(viewManager.calendarDate.getMonth() + 1);
      viewManager.renderCalendarView();
    });
  }

  _bindPomodoro() {
    // Clicking the pomodoro task label allows setting focused task
    document.getElementById('pomo-task-label')?.addEventListener('click', () => {
      const taskId = viewManager.focusedTaskId;
      if (taskId) {
        const task = taskManager.getById(taskId);
        if (task) pomodoro.setFocusTask(taskId, task.title);
      } else {
        this.showToast('Select a task first, then click the timer to focus on it', 'info');
      }
    });
  }

  _bindMiscUI() {
    // Settings btn
    document.getElementById('settings-btn')?.addEventListener('click', () => {
      this.showToast('Settings panel coming soon!', 'info');
    });

    // Close modals on overlay click
    ['quick-add-overlay', 'command-palette-overlay'].forEach(id => {
      document.getElementById(id)?.addEventListener('click', (e) => {
        if (e.target.id === id) {
          document.getElementById(id).classList.remove('open');
        }
      });
    });
  }

  _watchInputFocus() {
    // Re-enable/disable keyboard shortcuts based on modal states
    const observer = new MutationObserver(() => {
      const modalOpen = !![
        'quick-add-overlay', 'command-palette-overlay', 'shortcuts-overlay', 'add-project-overlay'
      ].find(id => document.getElementById(id)?.classList.contains('open'));
      // Only disable sequential shortcuts, Cmd combos and Escape still work
    });

    document.querySelectorAll('.modal-overlay').forEach(el => {
      observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    });
  }

  /* =====================================================
     Utilities
  ===================================================== */

  _escHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  _truncate(str, maxLen = 40) {
    if (!str) return '';
    return str.length > maxLen ? str.slice(0, maxLen) + '…' : str;
  }
}

/* =====================================================
   Bootstrap
===================================================== */
document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
  app.init();
});

