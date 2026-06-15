/**
 * DragDropManager — Drag & drop for task rows and kanban cards
 * Supports both mouse (HTML5 DnD) and touch events
 */
class DragDropManager {
  constructor() {
    this.dragging = null;
    this.ghost = null;
    this.placeholder = null;
    this.offsetX = 0;
    this.offsetY = 0;
    this.touchDragging = false;

    this._onMouseMove = this._onMouseMove.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onTouchMove = this._onTouchMove.bind(this);
    this._onTouchEnd = this._onTouchEnd.bind(this);
  }

  /**
   * Initialize event delegation on the document
   */
  init() {
    // List view drag
    document.addEventListener('mousedown', (e) => {
      const row = e.target.closest('.task-row[draggable]');
      if (row && !e.target.closest('button') && !e.target.closest('.task-checkbox') && !e.target.closest('.task-title.editing')) {
        this._startDrag(e, row, 'list');
      }
    }, { passive: true });

    // Kanban card drag
    document.addEventListener('mousedown', (e) => {
      const card = e.target.closest('.kanban-card[draggable]');
      if (card && !e.target.closest('button')) {
        this._startDrag(e, card, 'board');
      }
    }, { passive: true });

    // Touch support — list
    document.addEventListener('touchstart', (e) => {
      const row = e.target.closest('.task-row[draggable]');
      if (row && !e.target.closest('button') && !e.target.closest('.task-checkbox')) {
        this._startTouch(e, row, 'list');
      }
    }, { passive: true });

    // Touch support — board
    document.addEventListener('touchstart', (e) => {
      const card = e.target.closest('.kanban-card[draggable]');
      if (card && !e.target.closest('button')) {
        this._startTouch(e, card, 'board');
      }
    }, { passive: true });
  }

  /* =====================================================
     Mouse Drag
  ===================================================== */

  _startDrag(e, element, type) {
    // Only start on left button
    if (e.button !== 0) return;

    this.dragging = element;
    this.dragType = type;

    const rect = element.getBoundingClientRect();
    this.offsetX = e.clientX - rect.left;
    this.offsetY = e.clientY - rect.top;

    // Create ghost
    this._createGhost(element, rect, e.clientX, e.clientY);

    // Mark original as dragging
    element.classList.add('dragging');

    // Create placeholder for list view
    if (type === 'list') {
      this.placeholder = document.createElement('li');
      this.placeholder.className = 'task-drag-placeholder';
      element.parentNode.insertBefore(this.placeholder, element.nextSibling);
    }

    document.addEventListener('mousemove', this._onMouseMove);
    document.addEventListener('mouseup', this._onMouseUp);

    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
  }

  _onMouseMove(e) {
    if (!this.ghost || !this.dragging) return;

    const x = e.clientX - this.offsetX;
    const y = e.clientY - this.offsetY;
    this.ghost.style.left = x + 'px';
    this.ghost.style.top = y + 'px';

    if (this.dragType === 'list') {
      this._handleListDropZone(e);
    } else if (this.dragType === 'board') {
      this._handleBoardDropZone(e);
    }
  }

  _onMouseUp(e) {
    if (!this.dragging) return;

    if (this.dragType === 'board') {
      this._finishBoardDrop(e);
    } else {
      this._finishListDrop();
    }

    this._cleanup();
  }

  /* =====================================================
     Touch Drag
  ===================================================== */

  _startTouch(e, element, type) {
    const touch = e.touches[0];
    this.dragging = element;
    this.dragType = type;
    this.touchDragging = true;

    const rect = element.getBoundingClientRect();
    this.offsetX = touch.clientX - rect.left;
    this.offsetY = touch.clientY - rect.top;

    this._createGhost(element, rect, touch.clientX, touch.clientY);
    element.classList.add('dragging');

    if (type === 'list') {
      this.placeholder = document.createElement('li');
      this.placeholder.className = 'task-drag-placeholder';
      element.parentNode.insertBefore(this.placeholder, element.nextSibling);
    }

    document.addEventListener('touchmove', this._onTouchMove, { passive: false });
    document.addEventListener('touchend', this._onTouchEnd);
    document.addEventListener('touchcancel', this._onTouchEnd);
  }

  _onTouchMove(e) {
    e.preventDefault();
    const touch = e.touches[0];
    if (!this.ghost || !this.dragging) return;

    const x = touch.clientX - this.offsetX;
    const y = touch.clientY - this.offsetY;
    this.ghost.style.left = x + 'px';
    this.ghost.style.top = y + 'px';

    const fakeEvent = { clientX: touch.clientX, clientY: touch.clientY };
    if (this.dragType === 'list') {
      this._handleListDropZone(fakeEvent);
    } else if (this.dragType === 'board') {
      this._handleBoardDropZone(fakeEvent);
    }
  }

  _onTouchEnd(e) {
    const touch = e.changedTouches ? e.changedTouches[0] : null;
    if (this.dragType === 'board' && touch) {
      this._finishBoardDrop({ clientX: touch.clientX, clientY: touch.clientY });
    } else {
      this._finishListDrop();
    }
    this._cleanup();
    document.removeEventListener('touchmove', this._onTouchMove);
    document.removeEventListener('touchend', this._onTouchEnd);
    document.removeEventListener('touchcancel', this._onTouchEnd);
  }

  /* =====================================================
     List Drop Logic
  ===================================================== */

  _handleListDropZone(e) {
    if (!this.placeholder) return;

    // Find the task row under the cursor (excluding the ghost and the original)
    const rows = [...document.querySelectorAll('.task-row:not(.dragging)')];
    let target = null;
    let insertBefore = false;

    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (e.clientY < rect.bottom && e.clientY >= rect.top) {
        target = row;
        insertBefore = e.clientY < midY;
        break;
      }
    }

    if (target) {
      // Remove highlight from all
      rows.forEach(r => r.classList.remove('drag-over'));
      if (insertBefore) {
        target.parentNode.insertBefore(this.placeholder, target);
      } else {
        target.parentNode.insertBefore(this.placeholder, target.nextSibling);
      }
    }
  }

  _finishListDrop() {
    if (!this.placeholder || !this.dragging) return;

    // Move dragged element to placeholder position
    this.placeholder.parentNode.insertBefore(this.dragging, this.placeholder);

    // Collect new order from DOM
    const taskList = this.dragging.closest('.task-list');
    if (taskList) {
      const ids = [...taskList.querySelectorAll('.task-row')].map(r => r.dataset.taskId);
      taskManager.reorder(ids);
    }
  }

  /* =====================================================
     Board Drop Logic
  ===================================================== */

  _handleBoardDropZone(e) {
    // Highlight kanban columns
    document.querySelectorAll('.kanban-column').forEach(col => {
      col.classList.remove('drop-target');
      const rect = col.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right &&
          e.clientY >= rect.top && e.clientY <= rect.bottom) {
        col.classList.add('drop-target');
      }
    });
  }

  _finishBoardDrop(e) {
    const taskId = this.dragging.dataset.taskId;
    if (!taskId) return;

    // Find which column we're over
    let targetColumn = null;
    document.querySelectorAll('.kanban-column').forEach(col => {
      const rect = col.getBoundingClientRect();
      if (e.clientX >= rect.left && e.clientX <= rect.right &&
          e.clientY >= rect.top && e.clientY <= rect.bottom) {
        targetColumn = col;
      }
    });

    if (targetColumn) {
      const newStatus = targetColumn.dataset.status;
      const task = taskManager.getById(taskId);
      if (task && task.status !== newStatus) {
        if (newStatus === 'done') {
          if (window.app) app.completeTask(taskId, true);
        } else {
          taskManager.update(taskId, { status: newStatus });
          if (window.app) app.onTaskUpdated(taskId);
        }
      }
    }

    // Remove all drop-target highlights
    document.querySelectorAll('.kanban-column').forEach(c => c.classList.remove('drop-target'));
  }

  /* =====================================================
     Ghost Element
  ===================================================== */

  _createGhost(element, rect, clientX, clientY) {
    this.ghost = element.cloneNode(true);
    this.ghost.className = element.className + ' drag-ghost';
    this.ghost.style.position = 'fixed';
    this.ghost.style.width = rect.width + 'px';
    this.ghost.style.height = rect.height + 'px';
    this.ghost.style.left = (clientX - this.offsetX) + 'px';
    this.ghost.style.top = (clientY - this.offsetY) + 'px';
    this.ghost.style.pointerEvents = 'none';
    this.ghost.style.zIndex = '9999';
    this.ghost.style.margin = '0';
    document.body.appendChild(this.ghost);
  }

  /* =====================================================
     Cleanup
  ===================================================== */

  _cleanup() {
    if (this.ghost) {
      this.ghost.remove();
      this.ghost = null;
    }
    if (this.placeholder) {
      this.placeholder.remove();
      this.placeholder = null;
    }
    if (this.dragging) {
      this.dragging.classList.remove('dragging');
      this.dragging = null;
    }
    document.querySelectorAll('.task-row.drag-over').forEach(r => r.classList.remove('drag-over'));
    document.querySelectorAll('.kanban-column.drop-target').forEach(c => c.classList.remove('drop-target'));

    document.removeEventListener('mousemove', this._onMouseMove);
    document.removeEventListener('mouseup', this._onMouseUp);

    document.body.style.userSelect = '';
    document.body.style.cursor = '';
    this.touchDragging = false;
  }
}

// Singleton
const dragDrop = new DragDropManager();
