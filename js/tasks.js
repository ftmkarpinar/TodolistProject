/**
 * TaskManager — Task & Project CRUD with localStorage persistence
 */
class TaskManager {
  constructor() {
    this.tasks = [];
    this.projects = [];
    this.labels = [];
    this._load();
  }

  /* =====================================================
     Persistence
  ===================================================== */
  _load() {
    this.tasks    = storage.load(storage.keys.tasks, []);
    this.projects = storage.load(storage.keys.projects, []);
    this.labels   = storage.load(storage.keys.labels, []);
  }

  _saveTasks()    { storage.save(storage.keys.tasks, this.tasks); }
  _saveProjects() { storage.save(storage.keys.projects, this.projects); }
  _saveLabels()   { storage.save(storage.keys.labels, this.labels); }

  /* =====================================================
     ID Generation
  ===================================================== */
  _genId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* =====================================================
     Task CRUD
  ===================================================== */

  /**
   * Create a new task
   * @param {object} data - Task fields
   * @returns {object} created task
   */
  create(data) {
    const task = {
      id:          this._genId(),
      title:       data.title || 'Untitled Task',
      description: data.description || '',
      priority:    data.priority || 4,
      status:      data.status || 'todo',
      dueDate:     data.dueDate ? new Date(data.dueDate).toISOString() : null,
      startDate:   data.startDate ? new Date(data.startDate).toISOString() : null,
      projectId:   data.projectId || null,
      labels:      data.labels || [],
      subtasks:    data.subtasks || [],
      recurrence:  data.recurrence || null,
      reminder:    data.reminder || null,
      createdAt:   new Date().toISOString(),
      completedAt: null,
      timeEstimate: data.timeEstimate || null,
      focusTime:   0,
      notes:       data.notes || '',
      parentId:    data.parentId || null,
      order:       this.tasks.length
    };
    this.tasks.push(task);
    this._saveTasks();
    return task;
  }

  /**
   * Update a task by id
   * @param {string} id
   * @param {object} data - Partial update fields
   * @returns {object|null} updated task
   */
  update(id, data) {
    const idx = this.tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    const updated = { ...this.tasks[idx], ...data, updatedAt: new Date().toISOString() };
    this.tasks[idx] = updated;
    this._saveTasks();
    return updated;
  }

  /**
   * Delete a task by id
   * @param {string} id
   * @returns {object|null} deleted task
   */
  delete(id) {
    const idx = this.tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    const deleted = this.tasks[idx];
    this.tasks.splice(idx, 1);
    // Also delete subtasks
    this.tasks = this.tasks.filter(t => t.parentId !== id);
    this._saveTasks();
    return deleted;
  }

  /**
   * Mark a task as complete
   * @param {string} id
   * @returns {object|null}
   */
  complete(id) {
    return this.update(id, {
      status: 'done',
      completedAt: new Date().toISOString()
    });
  }

  /**
   * Restore a completed task to todo
   * @param {string} id
   */
  uncomplete(id) {
    return this.update(id, { status: 'todo', completedAt: null });
  }

  /**
   * Get task by id
   * @param {string} id
   */
  getById(id) {
    return this.tasks.find(t => t.id === id) || null;
  }

  /**
   * Get all non-deleted tasks
   */
  getAll() {
    return this.tasks.filter(t => !t._deleted);
  }

  /**
   * Get active (not done) tasks
   */
  getActive() {
    return this.tasks.filter(t => t.status !== 'done' && !t.parentId);
  }

  /**
   * Get tasks in a project
   * @param {string} projectId
   */
  getByProject(projectId) {
    if (!projectId) return this.tasks.filter(t => !t.projectId && !t.parentId);
    return this.tasks.filter(t => t.projectId === projectId && !t.parentId);
  }

  /**
   * Get tasks due today
   */
  getToday() {
    const today = this._todayStr();
    return this.tasks.filter(t => {
      if (!t.dueDate || t.status === 'done' || t.parentId) return false;
      return this._dateStr(t.dueDate) === today;
    });
  }

  /**
   * Get overdue tasks
   */
  getOverdue() {
    const today = this._todayStr();
    return this.tasks.filter(t => {
      if (!t.dueDate || t.status === 'done' || t.parentId) return false;
      return this._dateStr(t.dueDate) < today;
    });
  }

  /**
   * Get upcoming tasks (next N days, exclusive of today)
   * @param {number} days
   */
  getUpcoming(days = 7) {
    const today = new Date();
    today.setHours(0,0,0,0);
    const future = new Date(today.getTime() + days * 86400000);
    return this.tasks.filter(t => {
      if (!t.dueDate || t.status === 'done' || t.parentId) return false;
      const d = new Date(t.dueDate);
      d.setHours(0,0,0,0);
      return d > today && d <= future;
    });
  }

  /**
   * Get inbox tasks (no project, not done)
   */
  getInbox() {
    return this.tasks.filter(t => !t.projectId && t.status !== 'done' && !t.parentId);
  }

  /**
   * Search tasks by query
   * @param {string} query
   */
  search(query) {
    if (!query) return [];
    const q = query.toLowerCase();
    return this.tasks.filter(t =>
      t.title.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.notes.toLowerCase().includes(q)
    );
  }

  /**
   * Get subtasks for a parent
   * @param {string} parentId
   */
  getSubtasks(parentId) {
    return this.tasks.filter(t => t.parentId === parentId);
  }

  /**
   * Reorder tasks (update order property)
   * @param {string[]} ids - ordered array of task ids
   */
  reorder(ids) {
    ids.forEach((id, index) => {
      const t = this.tasks.find(t => t.id === id);
      if (t) t.order = index;
    });
    this._saveTasks();
  }

  /**
   * Add focus time to a task
   * @param {string} id
   * @param {number} seconds
   */
  addFocusTime(id, seconds) {
    const task = this.tasks.find(t => t.id === id);
    if (!task) return;
    task.focusTime = (task.focusTime || 0) + seconds;
    this._saveTasks();
  }

  /* =====================================================
     Project CRUD
  ===================================================== */

  /**
   * Create a project
   * @param {object} data
   */
  createProject(data) {
    const project = {
      id:          this._genId(),
      name:        data.name || 'New Project',
      color:       data.color || '#7c3aed',
      icon:        data.icon || 'folder',
      description: data.description || '',
      status:      'active',
      order:       this.projects.length,
      createdAt:   new Date().toISOString()
    };
    this.projects.push(project);
    this._saveProjects();
    return project;
  }

  /**
   * Update a project
   * @param {string} id
   * @param {object} data
   */
  updateProject(id, data) {
    const idx = this.projects.findIndex(p => p.id === id);
    if (idx === -1) return null;
    this.projects[idx] = { ...this.projects[idx], ...data };
    this._saveProjects();
    return this.projects[idx];
  }

  /**
   * Delete a project
   * @param {string} id
   */
  deleteProject(id) {
    const idx = this.projects.findIndex(p => p.id === id);
    if (idx === -1) return null;
    const deleted = this.projects[idx];
    this.projects.splice(idx, 1);
    // Move tasks to inbox
    this.tasks.forEach(t => { if (t.projectId === id) t.projectId = null; });
    this._saveProjects();
    this._saveTasks();
    return deleted;
  }

  /**
   * Get project by id
   * @param {string} id
   */
  getProjectById(id) {
    return this.projects.find(p => p.id === id) || null;
  }

  /**
   * Get all projects sorted by order
   */
  getAllProjects() {
    return [...this.projects].sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  /* =====================================================
     Label CRUD
  ===================================================== */

  createLabel(data) {
    const label = {
      id:    this._genId(),
      name:  data.name || 'Label',
      color: data.color || '#8b8b9a'
    };
    this.labels.push(label);
    this._saveLabels();
    return label;
  }

  updateLabel(id, data) {
    const idx = this.labels.findIndex(l => l.id === id);
    if (idx === -1) return null;
    this.labels[idx] = { ...this.labels[idx], ...data };
    this._saveLabels();
    return this.labels[idx];
  }

  deleteLabel(id) {
    const idx = this.labels.findIndex(l => l.id === id);
    if (idx === -1) return null;
    const deleted = this.labels[idx];
    this.labels.splice(idx, 1);
    // Remove from tasks
    this.tasks.forEach(t => {
      t.labels = (t.labels || []).filter(name => name !== deleted.name);
    });
    this._saveLabels();
    this._saveTasks();
    return deleted;
  }

  getAllLabels() {
    return [...this.labels];
  }

  getLabelByName(name) {
    return this.labels.find(l => l.name.toLowerCase() === name.toLowerCase()) || null;
  }

  /* =====================================================
     Stats
  ===================================================== */

  /**
   * Get completion stats
   * @returns {object}
   */
  getStats() {
    const all = this.tasks.filter(t => !t.parentId);
    const done = all.filter(t => t.status === 'done');
    const today = this.getToday();
    const overdue = this.getOverdue();
    const todayCompletedStr = this._todayStr();
    const completedToday = done.filter(t => {
      if (!t.completedAt) return false;
      return this._dateStr(t.completedAt) === todayCompletedStr;
    });

    const byPriority = { 1: 0, 2: 0, 3: 0, 4: 0 };
    all.filter(t => t.status !== 'done').forEach(t => { byPriority[t.priority] = (byPriority[t.priority] || 0) + 1; });

    return {
      total: all.length,
      done: done.length,
      active: all.length - done.length,
      today: today.length,
      overdue: overdue.length,
      completedToday: completedToday.length,
      completionRate: all.length > 0 ? Math.round((done.length / all.length) * 100) : 0,
      byPriority
    };
  }

  /* =====================================================
     Utility
  ===================================================== */
  _todayStr() {
    return this._dateStr(new Date().toISOString());
  }

  _dateStr(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  /**
   * Determine due status of a task
   * @param {object} task
   * @returns {'overdue'|'today'|'soon'|'default'|null}
   */
  getDueStatus(task) {
    if (!task.dueDate) return null;
    const today = this._todayStr();
    const due = this._dateStr(task.dueDate);
    if (due < today) return 'overdue';
    if (due === today) return 'today';
    const d = new Date(task.dueDate);
    const now = new Date();
    now.setHours(0,0,0,0);
    const diff = Math.ceil((d - now) / 86400000);
    if (diff <= 3) return 'soon';
    return 'default';
  }

  /**
   * Format a due date for display
   * @param {string} isoStr
   * @returns {string}
   */
  formatDueDate(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 86400000);
    const t = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

    if (t(d) === t(today)) return 'Today';
    if (t(d) === t(tomorrow)) return 'Tomorrow';

    const yesterday = new Date(today.getTime() - 86400000);
    if (t(d) === t(yesterday)) return 'Yesterday';

    const diff = Math.round((d - today) / 86400000);
    if (diff > 1 && diff <= 6) return d.toLocaleDateString('en-US', { weekday: 'short' });
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
}

// Singleton
const taskManager = new TaskManager();
