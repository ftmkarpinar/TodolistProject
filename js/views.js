/**
 * ViewManager — Renders list, board, calendar, and dashboard views
 */
class ViewManager {
  constructor() {
    this.currentView = 'inbox';
    this.currentViewType = 'list'; // list | board | calendar | dashboard
    this.calendarDate = new Date();
    this.focusedTaskId = null;
    this.selectedTaskId = null;
  }

  /* =====================================================
     View Switching
  ===================================================== */

  /**
   * Switch the main nav section (inbox, today, upcoming, overdue, project-*)
   * @param {string} viewName
   */
  switchView(viewName) {
    this.currentView = viewName;
    this._updateMainTitle(viewName);
    this.refresh();
    this._updateSidebarActive(viewName);
  }

  /**
   * Switch the view type (list, board, calendar, dashboard)
   * @param {string} type
   */
  switchViewType(type) {
    this.currentViewType = type;
    // Show/hide view panels
    document.querySelectorAll('.view').forEach(v => {
      v.classList.remove('active');
    });
    const target = document.getElementById(`view-${type}`);
    if (target) {
      requestAnimationFrame(() => {
        target.classList.add('active');
      });
    }
    // Update view buttons
    document.querySelectorAll('.view-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.viewType === type);
    });
    this.refresh();
  }

  /**
   * Refresh current view
   */
  refresh() {
    const tasks = this._getViewTasks();
    if (this.currentViewType === 'list') {
      this.renderListView(tasks);
    } else if (this.currentViewType === 'board') {
      this.renderBoardView(tasks);
    } else if (this.currentViewType === 'calendar') {
      this.renderCalendarView(tasks);
    } else if (this.currentViewType === 'dashboard') {
      this.renderDashboard();
    }
    this._updateCountBadges();
  }

  /**
   * Get tasks for the current view
   */
  _getViewTasks() {
    if (this.currentView === 'inbox') return taskManager.getInbox();
    if (this.currentView === 'today') return taskManager.getToday();
    if (this.currentView === 'upcoming') return taskManager.getUpcoming(14);
    if (this.currentView === 'overdue') return taskManager.getOverdue();
    if (this.currentView.startsWith('project-')) {
      const pid = this.currentView.replace('project-', '');
      return taskManager.getByProject(pid).filter(t => t.status !== 'done');
    }
    return taskManager.getActive();
  }

  /* =====================================================
     List View
  ===================================================== */

  /**
   * Render grouped list view
   * @param {object[]} tasks
   */
  renderListView(tasks) {
    const container = document.getElementById('task-list-container');
    if (!container) return;

    if (tasks.length === 0) {
      container.innerHTML = this._emptyState();
      return;
    }

    // Group tasks
    let sections = [];
    if (this.currentView === 'today' || this.currentView === 'overdue') {
      // Group by priority
      sections = this._groupByPriority(tasks);
    } else if (this.currentView === 'upcoming') {
      // Group by date
      sections = this._groupByDate(tasks);
    } else {
      // Group by status: in-progress first, then by priority
      sections = this._groupByStatus(tasks);
    }

    container.innerHTML = sections.map(s => this._renderSection(s)).join('');
    this._bindTaskRowEvents(container);
    this._bindAddTaskEvents(container);
  }

  _groupByPriority(tasks) {
    const groups = { 1: [], 2: [], 3: [], 4: [] };
    tasks.forEach(t => { (groups[t.priority] = groups[t.priority] || []).push(t); });
    return [
      { title: 'Priority 1', tasks: groups[1] || [], priority: 1 },
      { title: 'Priority 2', tasks: groups[2] || [], priority: 2 },
      { title: 'Priority 3', tasks: groups[3] || [], priority: 3 },
      { title: 'Priority 4', tasks: groups[4] || [], priority: 4 },
    ].filter(s => s.tasks.length > 0);
  }

  _groupByDate(tasks) {
    const groups = {};
    const today = new Date();
    today.setHours(0,0,0,0);

    tasks.forEach(t => {
      const d = new Date(t.dueDate);
      d.setHours(0,0,0,0);
      const diff = Math.ceil((d - today) / 86400000);
      let label;
      if (diff === 0) label = 'Today';
      else if (diff === 1) label = 'Tomorrow';
      else if (diff <= 7) label = d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
      else label = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

      if (!groups[label]) groups[label] = [];
      groups[label].push(t);
    });

    return Object.entries(groups).map(([title, tasks]) => ({ title, tasks }));
  }

  _groupByStatus(tasks) {
    const inProgress = tasks.filter(t => t.status === 'in-progress');
    const todo = tasks.filter(t => t.status === 'todo');
    const blocked = tasks.filter(t => t.status === 'blocked');
    const sections = [];
    if (inProgress.length) sections.push({ title: 'In Progress', tasks: inProgress, status: 'in-progress' });
    if (blocked.length) sections.push({ title: 'Blocked', tasks: blocked, status: 'blocked' });
    if (todo.length) sections.push({ title: 'To Do', tasks: todo, status: 'todo' });
    if (!sections.length) sections.push({ title: 'Tasks', tasks });
    return sections;
  }

  _renderSection(section) {
    return `
      <div class="task-section" data-section="${section.title}">
        <div class="task-section-header">
          <span class="task-section-title">${this._escHtml(section.title)}</span>
          <span class="task-section-count">${section.tasks.length}</span>
          <svg class="task-section-toggle" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>
        </div>
        <ul class="task-list" data-droppable="true">
          ${section.tasks.map(t => this.renderTaskRow(t)).join('')}
        </ul>
        <button class="add-task-btn" data-add-task>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Add task
        </button>
      </div>
    `;
  }

  /**
   * Render a single task row
   * @param {object} task
   * @returns {string} HTML
   */
  renderTaskRow(task) {
    const project = task.projectId ? taskManager.getProjectById(task.projectId) : null;
    const dueStatus = taskManager.getDueStatus(task);
    const subtasks = taskManager.getSubtasks(task.id);
    const completedSubs = subtasks.filter(s => s.status === 'done').length;
    const isFocused = this.focusedTaskId === task.id;

    return `
      <li class="task-row priority-${task.priority} ${task.status === 'done' ? 'done' : ''} ${isFocused ? 'focused' : ''}"
          data-task-id="${task.id}"
          data-priority="${task.priority}"
          draggable="true"
          tabindex="0">
        <div class="task-checkbox ${task.status === 'done' ? 'checked' : ''}" data-check="${task.id}" title="Complete task"></div>
        <div class="task-content">
          <div class="task-title ${task.status === 'done' ? 'line-through opacity-50' : ''}">${this._escHtml(task.title)}</div>
          <div class="task-meta">
            ${dueStatus ? this._dueBadge(task, dueStatus) : ''}
            ${task.recurrence ? `<span class="recurrence-icon" title="${task.recurrence.label}"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.68"/></svg></span>` : ''}
            ${project ? `<span class="project-tag"><span class="project-tag-dot" style="background:${project.color}"></span>${this._escHtml(project.name)}</span>` : ''}
            ${(task.labels || []).map(l => this._labelChip(l)).join('')}
            ${subtasks.length > 0 ? `<span class="subtask-badge"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg> ${completedSubs}/${subtasks.length}</span>` : ''}
          </div>
        </div>
        <div class="task-actions">
          <button class="task-action-btn" data-action="focus-pomo" data-task-id="${task.id}" title="Focus with Pomodoro">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </button>
          <button class="task-action-btn" data-action="edit" data-task-id="${task.id}" title="Edit (E)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
          </button>
          <button class="task-action-btn danger" data-action="delete" data-task-id="${task.id}" title="Delete (Del)">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button>
        </div>
      </li>
    `;
  }

  _dueBadge(task, status) {
    const label = taskManager.formatDueDate(task.dueDate);
    const cls = {
      overdue: 'due-badge--overdue',
      today: 'due-badge--today',
      soon: 'due-badge--soon',
      default: 'due-badge--default'
    }[status] || 'due-badge--default';
    return `<span class="due-badge ${cls}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
      ${label}
    </span>`;
  }

  _labelChip(name) {
    const label = taskManager.getLabelByName(name);
    const color = label ? label.color : '#8b8b9a';
    return `<span class="label-chip" style="background:${color}20;color:${color}">@${this._escHtml(name)}</span>`;
  }

  _emptyState() {
    const messages = {
      inbox: { title: 'Inbox is clear', desc: 'New tasks without a project land here. Add your first task to get started.', cta: 'Add Task' },
      today: { title: 'Nothing due today', desc: 'Great job! You have no tasks due today. Enjoy your productive day.', cta: 'Add Task for Today' },
      upcoming: { title: 'No upcoming tasks', desc: 'Your schedule is clear for the coming days. Plan ahead by adding new tasks.', cta: 'Add Task' },
      overdue: { title: 'No overdue tasks', desc: "You're all caught up! No overdue tasks. Keep it up.", cta: null },
    };
    const m = messages[this.currentView] || { title: 'No tasks', desc: 'This project is empty. Add tasks to get started.', cta: 'Add Task' };
    return `
      <div class="empty-state">
        <div class="empty-state-icon">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="20 6 9 17 4 12"/></svg>
        </div>
        <div class="empty-state-title">${m.title}</div>
        <div class="empty-state-desc">${m.desc}</div>
        ${m.cta ? `<button class="btn btn-primary" id="empty-add-btn"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>${m.cta}</button>` : ''}
      </div>
    `;
  }

  _bindTaskRowEvents(container) {
    // Section collapse
    container.querySelectorAll('.task-section-header').forEach(hdr => {
      hdr.addEventListener('click', () => {
        const section = hdr.closest('.task-section');
        section.classList.toggle('collapsed');
      });
    });
  }

  _bindAddTaskEvents(container) {
    container.querySelectorAll('[data-add-task]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.app) app.openQuickAdd();
      });
    });
    const emptyBtn = container.querySelector('#empty-add-btn');
    if (emptyBtn) emptyBtn.addEventListener('click', () => { if (window.app) app.openQuickAdd(); });
  }

  /* =====================================================
     Board View
  ===================================================== */

  /**
   * Render Kanban board
   * @param {object[]} tasks
   */
  renderBoardView(tasks) {
    const allTasks = taskManager.getAll().filter(t => !t.parentId);
    const cols = {
      'todo': document.getElementById('kanban-todo'),
      'in-progress': document.getElementById('kanban-in-progress'),
      'blocked': document.getElementById('kanban-blocked'),
      'done': document.getElementById('kanban-done'),
    };
    const counts = { 'todo': 0, 'in-progress': 0, 'blocked': 0, 'done': 0 };

    Object.values(cols).forEach(c => { if (c) c.innerHTML = ''; });

    // Filter based on current view
    let displayTasks = allTasks;
    if (this.currentView.startsWith('project-')) {
      const pid = this.currentView.replace('project-', '');
      displayTasks = allTasks.filter(t => t.projectId === pid);
    } else if (this.currentView === 'today') {
      const todayTasks = taskManager.getToday();
      const ids = new Set(todayTasks.map(t => t.id));
      displayTasks = allTasks.filter(t => ids.has(t.id));
    }

    displayTasks.forEach(task => {
      const status = task.status || 'todo';
      const col = cols[status];
      if (!col) return;
      counts[status]++;
      const card = document.createElement('div');
      card.innerHTML = this.renderKanbanCard(task);
      col.appendChild(card.firstElementChild);
    });

    // Update counts
    document.getElementById('board-todo-count').textContent = counts['todo'];
    document.getElementById('board-progress-count').textContent = counts['in-progress'];
    document.getElementById('board-blocked-count').textContent = counts['blocked'];
    document.getElementById('board-done-count').textContent = counts['done'];
  }

  /**
   * Render a single Kanban card
   * @param {object} task
   * @returns {string} HTML
   */
  renderKanbanCard(task) {
    const project = task.projectId ? taskManager.getProjectById(task.projectId) : null;
    const dueStatus = taskManager.getDueStatus(task);
    const subtasks = taskManager.getSubtasks(task.id);

    return `
      <div class="kanban-card priority-${task.priority}" data-task-id="${task.id}" data-priority="${task.priority}" draggable="true">
        <div class="kanban-card-title">${this._escHtml(task.title)}</div>
        <div class="kanban-card-meta">
          ${dueStatus ? this._dueBadge(task, dueStatus) : ''}
          ${project ? `<span class="project-tag"><span class="project-tag-dot" style="background:${project.color}"></span>${this._escHtml(project.name)}</span>` : ''}
          ${subtasks.length > 0 ? `<span class="subtask-badge">${subtasks.filter(s=>s.status==='done').length}/${subtasks.length}</span>` : ''}
          ${(task.labels||[]).map(l => this._labelChip(l)).join('')}
        </div>
      </div>
    `;
  }

  /* =====================================================
     Calendar View
  ===================================================== */

  /**
   * Render monthly calendar
   */
  renderCalendarView() {
    const grid = document.getElementById('calendar-grid');
    const title = document.getElementById('calendar-title');
    if (!grid) return;

    const year = this.calendarDate.getFullYear();
    const month = this.calendarDate.getMonth();

    title.textContent = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const daysInPrev = new Date(year, month, 0).getDate();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;

    // Build task map
    const taskMap = {};
    taskManager.getAll().forEach(t => {
      if (!t.dueDate || t.parentId) return;
      const d = new Date(t.dueDate);
      const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
      if (!taskMap[key]) taskMap[key] = [];
      taskMap[key].push(t);
    });

    let html = '';
    const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;

    for (let i = 0; i < totalCells; i++) {
      let dayNum, dateObj, isOtherMonth = false;

      if (i < firstDay) {
        dayNum = daysInPrev - firstDay + i + 1;
        dateObj = new Date(year, month - 1, dayNum);
        isOtherMonth = true;
      } else if (i >= firstDay + daysInMonth) {
        dayNum = i - firstDay - daysInMonth + 1;
        dateObj = new Date(year, month + 1, dayNum);
        isOtherMonth = true;
      } else {
        dayNum = i - firstDay + 1;
        dateObj = new Date(year, month, dayNum);
      }

      const dateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth()+1).padStart(2,'0')}-${String(dateObj.getDate()).padStart(2,'0')}`;
      const isToday = dateStr === todayStr;
      const dayTasks = taskMap[dateStr] || [];

      html += `
        <div class="calendar-day ${isOtherMonth ? 'other-month' : ''} ${isToday ? 'today' : ''}" data-date="${dateStr}">
          <div class="calendar-day-num">${dayNum}</div>
          <div class="calendar-day-tasks">
            ${dayTasks.slice(0, 3).map(t => {
              const priorityColors = { 1: '#ef4444', 2: '#f97316', 3: '#eab308', 4: '#6b7280' };
              const color = priorityColors[t.priority] || '#6b7280';
              return `<div class="calendar-task-dot" data-task-id="${t.id}">
                <span class="dot" style="background:${color}"></span>
                ${this._escHtml(t.title.substring(0, 20))}${t.title.length > 20 ? '…' : ''}
              </div>`;
            }).join('')}
            ${dayTasks.length > 3 ? `<span class="calendar-more">+${dayTasks.length - 3} more</span>` : ''}
          </div>
        </div>
      `;
    }

    grid.innerHTML = html;

    // Bind click on calendar tasks
    grid.querySelectorAll('.calendar-task-dot[data-task-id]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const task = taskManager.getById(el.dataset.taskId);
        if (task && window.app) app.openTaskPanel(task);
      });
    });
  }

  /* =====================================================
     Dashboard View
  ===================================================== */

  renderDashboard() {
    const stats = taskManager.getStats();
    const karma = gamification ? gamification.getStats() : { karma: 0, streak: 0 };

    // Stat cards
    const el = (id) => document.getElementById(id);
    if (el('stat-today')) el('stat-today').textContent = stats.today;
    if (el('stat-completed')) el('stat-completed').textContent = stats.completedToday;
    if (el('stat-karma')) el('stat-karma').textContent = karma.karma;
    if (el('stat-streak')) el('stat-streak').textContent = karma.streak;

    // Completion ring
    const pct = stats.completionRate;
    const circumference = 2 * Math.PI * 50;
    const offset = circumference - (pct / 100) * circumference;
    const ring = el('completion-ring-fill');
    if (ring) ring.style.strokeDashoffset = offset;
    if (el('completion-percentage')) el('completion-percentage').textContent = `${pct}%`;

    // Priority bars
    const maxP = Math.max(...Object.values(stats.byPriority), 1);
    [1,2,3,4].forEach(p => {
      const count = stats.byPriority[p] || 0;
      const bar = el(`p${p}-bar`);
      const countEl = el(`p${p}-count`);
      if (bar) bar.style.width = `${(count / maxP) * 100}%`;
      if (countEl) countEl.textContent = count;
    });

    // Projects overview
    const projectsEl = el('projects-overview');
    if (projectsEl) {
      const projects = taskManager.getAllProjects();
      const allTasks = taskManager.getAll().filter(t => !t.parentId);
      const maxCount = Math.max(...projects.map(p => allTasks.filter(t => t.projectId === p.id).length), 1);

      projectsEl.innerHTML = projects.map(p => {
        const count = allTasks.filter(t => t.projectId === p.id).length;
        const pct = (count / maxCount) * 100;
        return `
          <div class="project-overview-row">
            <span class="project-overview-dot" style="background:${p.color}"></span>
            <span class="project-overview-name">${this._escHtml(p.name)}</span>
            <div class="project-overview-bar-bg">
              <div class="project-overview-bar-fill" style="width:${pct}%;background:${p.color}"></div>
            </div>
            <span class="project-overview-count">${count} task${count !== 1 ? 's' : ''}</span>
          </div>
        `;
      }).join('') || '<div style="color:var(--text-muted);font-size:13px;">No projects yet.</div>';
    }
  }

  /* =====================================================
     Sidebar & Badges
  ===================================================== */

  renderSidebar() {
    this._renderProjects();
    this._renderLabels();
    this._updateCountBadges();
  }

  _renderProjects() {
    const list = document.getElementById('projects-list');
    if (!list) return;
    const projects = taskManager.getAllProjects();
    list.innerHTML = projects.map(p => {
      const count = taskManager.getByProject(p.id).filter(t => t.status !== 'done').length;
      const isActive = this.currentView === `project-${p.id}`;
      return `
        <li class="sidebar-item" data-view="project-${p.id}">
          <button class="sidebar-link ${isActive ? 'active' : ''}">
            <span class="project-dot" style="background:${p.color}"></span>
            <span>${this._escHtml(p.name)}</span>
            ${count > 0 ? `<span class="sidebar-badge">${count}</span>` : ''}
          </button>
        </li>
      `;
    }).join('');

    // Bind click events
    list.querySelectorAll('.sidebar-item').forEach(item => {
      item.querySelector('button').addEventListener('click', () => {
        const view = item.dataset.view;
        if (window.app) app.navigateTo(view);
      });
    });
  }

  _renderLabels() {
    const list = document.getElementById('labels-list');
    if (!list) return;
    const labels = taskManager.getAllLabels();
    list.innerHTML = labels.map(l => `
      <li class="sidebar-item">
        <button class="sidebar-link">
          <span class="project-dot" style="background:${l.color}"></span>
          <span>${this._escHtml(l.name)}</span>
        </button>
      </li>
    `).join('');
  }

  _updateCountBadges() {
    const inboxCount = taskManager.getInbox().length;
    const todayCount = taskManager.getToday().length;
    const overdueCount = taskManager.getOverdue().length;

    const inboxEl = document.getElementById('inbox-count');
    const todayEl = document.getElementById('today-count');
    const overdueEl = document.getElementById('overdue-count');

    if (inboxEl) inboxEl.textContent = inboxCount;
    if (todayEl) todayEl.textContent = todayCount;
    if (overdueEl) {
      overdueEl.textContent = overdueCount;
      overdueEl.style.display = overdueCount > 0 ? 'inline-flex' : 'none';
    }
  }

  _updateSidebarActive(viewName) {
    document.querySelectorAll('.sidebar-link').forEach(link => {
      link.classList.remove('active');
    });
    const item = document.querySelector(`[data-view="${viewName}"] .sidebar-link`);
    if (item) item.classList.add('active');
  }

  _updateMainTitle(viewName) {
    const el = document.getElementById('main-title');
    if (!el) return;
    const titles = {
      inbox: 'Inbox',
      today: 'Today',
      upcoming: 'Upcoming',
      overdue: 'Overdue'
    };
    if (titles[viewName]) {
      el.textContent = titles[viewName];
    } else if (viewName.startsWith('project-')) {
      const pid = viewName.replace('project-', '');
      const project = taskManager.getProjectById(pid);
      el.textContent = project ? project.name : 'Project';
    }
  }

  /* =====================================================
     Task Panel
  ===================================================== */

  /**
   * Render task detail panel content
   * @param {object} task
   */
  renderTaskPanel(task) {
    const panel = document.getElementById('task-panel');
    const titleEl = document.getElementById('task-panel-title');
    const body = document.getElementById('task-panel-body');
    if (!panel || !body) return;

    titleEl.textContent = task.title;

    const project = task.projectId ? taskManager.getProjectById(task.projectId) : null;
    const subtasks = taskManager.getSubtasks(task.id);
    const priorityNames = { 1: 'P1 — Urgent', 2: 'P2 — High', 3: 'P3 — Medium', 4: 'P4 — Low' };
    const priorityColors = { 1: '#ef4444', 2: '#f97316', 3: '#eab308', 4: '#6b7280' };

    body.innerHTML = `
      <div class="task-panel-field">
        <div class="task-panel-field-label">Priority</div>
        <div class="task-panel-field-value" style="color:${priorityColors[task.priority]}" data-panel-edit="priority">
          ${priorityNames[task.priority] || 'P4 — Low'}
        </div>
      </div>

      <div class="task-panel-field">
        <div class="task-panel-field-label">Status</div>
        <div class="task-panel-field-value" data-panel-edit="status">
          ${this._statusLabel(task.status)}
        </div>
      </div>

      <div class="task-panel-field">
        <div class="task-panel-field-label">Due Date</div>
        <div class="task-panel-field-value" data-panel-edit="dueDate">
          ${task.dueDate ? taskManager.formatDueDate(task.dueDate) : 'No due date'}
        </div>
      </div>

      ${project ? `
      <div class="task-panel-field">
        <div class="task-panel-field-label">Project</div>
        <div class="task-panel-field-value" data-panel-edit="project">
          <span style="display:inline-flex;align-items:center;gap:6px">
            <span style="width:8px;height:8px;border-radius:50%;background:${project.color};display:inline-block"></span>
            ${this._escHtml(project.name)}
          </span>
        </div>
      </div>` : ''}

      ${task.recurrence ? `
      <div class="task-panel-field">
        <div class="task-panel-field-label">Recurrence</div>
        <div class="task-panel-field-value">${task.recurrence.label}</div>
      </div>` : ''}

      <div class="task-panel-field">
        <div class="task-panel-field-label">Notes</div>
        <textarea class="task-panel-description" placeholder="Add notes..." data-panel-notes="${task.id}">${this._escHtml(task.notes || '')}</textarea>
      </div>

      <div class="task-panel-field subtasks-section">
        <div class="task-panel-field-label">Subtasks (${subtasks.filter(s=>s.status==='done').length}/${subtasks.length})</div>
        ${subtasks.map(s => `
          <div class="subtask-item">
            <div class="subtask-checkbox ${s.status === 'done' ? 'checked' : ''}" data-sub-check="${s.id}"></div>
            <span class="subtask-title ${s.status === 'done' ? '' : ''}">${this._escHtml(s.title)}</span>
          </div>
        `).join('')}
        <input type="text" class="add-subtask-input" placeholder="Add subtask..." data-parent-id="${task.id}" />
      </div>

      <div class="task-panel-field">
        <div class="task-panel-field-label">Focus Time</div>
        <div class="task-panel-field-value">${this._formatFocusTime(task.focusTime || 0)}</div>
      </div>

      <div class="task-panel-field">
        <div class="task-panel-field-label">Created</div>
        <div class="task-panel-field-value">${new Date(task.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</div>
      </div>

      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn btn-ghost" style="flex:1" data-panel-complete="${task.id}">
          ${task.status === 'done' ? 'Reopen Task' : 'Complete Task'}
        </button>
        <button class="btn btn-ghost" style="color:var(--p1)" data-panel-delete="${task.id}">Delete</button>
      </div>
    `;

    // Bind notes textarea
    const notesArea = body.querySelector('[data-panel-notes]');
    if (notesArea) {
      notesArea.addEventListener('input', () => {
        taskManager.update(task.id, { notes: notesArea.value });
      });
    }

    // Subtask checkboxes
    body.querySelectorAll('[data-sub-check]').forEach(el => {
      el.addEventListener('click', () => {
        const subId = el.dataset.subCheck;
        const sub = taskManager.getById(subId);
        if (sub) {
          if (sub.status === 'done') taskManager.uncomplete(subId);
          else taskManager.complete(subId);
          this.renderTaskPanel(taskManager.getById(task.id));
        }
      });
    });

    // Add subtask
    const subtaskInput = body.querySelector('[data-parent-id]');
    if (subtaskInput) {
      subtaskInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && subtaskInput.value.trim()) {
          taskManager.create({ title: subtaskInput.value.trim(), parentId: task.id, priority: task.priority });
          this.renderTaskPanel(taskManager.getById(task.id));
        }
      });
    }

    // Complete / delete buttons
    const completeBtn = body.querySelector('[data-panel-complete]');
    if (completeBtn) {
      completeBtn.addEventListener('click', () => {
        if (window.app) app.completeTask(task.id);
        panel.classList.remove('open');
      });
    }

    const deleteBtn = body.querySelector('[data-panel-delete]');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        if (window.app) app.deleteTask(task.id);
        panel.classList.remove('open');
      });
    }

    panel.classList.add('open');
  }

  _statusLabel(status) {
    const map = { 'todo': 'To Do', 'in-progress': 'In Progress', 'blocked': 'Blocked', 'done': 'Done' };
    return map[status] || status;
  }

  _formatFocusTime(seconds) {
    if (!seconds) return '0 min';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    return `${m} min`;
  }

  /* =====================================================
     Utility
  ===================================================== */
  _escHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Set focused task row
   * @param {string|null} taskId
   */
  setFocusedTask(taskId) {
    // Remove old focus
    document.querySelectorAll('.task-row.focused').forEach(r => r.classList.remove('focused'));
    this.focusedTaskId = taskId;
    if (taskId) {
      const row = document.querySelector(`.task-row[data-task-id="${taskId}"]`);
      if (row) {
        row.classList.add('focused');
        row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  /**
   * Navigate task focus up/down
   * @param {number} direction - 1 or -1
   */
  navigateTask(direction) {
    const rows = [...document.querySelectorAll('.task-row')];
    if (!rows.length) return;
    let idx = this.focusedTaskId
      ? rows.findIndex(r => r.dataset.taskId === this.focusedTaskId)
      : -1;
    idx = Math.max(0, Math.min(rows.length - 1, idx + direction));
    const newId = rows[idx]?.dataset.taskId;
    if (newId) this.setFocusedTask(newId);
  }

  /**
   * Animate task completion
   * @param {string} taskId
   * @param {Function} callback
   */
  animateComplete(taskId, callback) {
    const row = document.querySelector(`.task-row[data-task-id="${taskId}"]`);
    if (!row) { callback && callback(); return; }
    const checkbox = row.querySelector('.task-checkbox');
    if (checkbox) checkbox.classList.add('checked');
    row.classList.add('completing');
    setTimeout(() => { callback && callback(); }, 400);
  }
}

// Singleton
const viewManager = new ViewManager();
