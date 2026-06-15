/**
 * GamificationManager — Karma points, levels, streaks
 */
class GamificationManager {
  constructor() {
    this.levels = [
      { name: 'Beginner',      min: 0 },
      { name: 'Apprentice',    min: 100 },
      { name: 'Practitioner',  min: 250 },
      { name: 'Expert',        min: 500 },
      { name: 'Master',        min: 1000 },
      { name: 'Grandmaster',   min: 2000 },
      { name: 'Legend',        min: 5000 },
      { name: 'Enlightened',   min: 10000 },
    ];

    this.pointsMap = { 1: 30, 2: 20, 3: 10, 4: 5 };
    this.dailyGoal = 5; // tasks per day to maintain streak

    this._state = this._load();
  }

  /* =====================================================
     Persistence
  ===================================================== */

  _load() {
    return storage.load(storage.keys.karma, {
      karma: 0,
      streak: 0,
      lastStreakDate: null,
      totalCompleted: 0,
      todayCompleted: 0,
      todayDate: null,
      penaltiesApplied: []
    });
  }

  _save() {
    storage.save(storage.keys.karma, this._state);
  }

  /* =====================================================
     Today Tracking
  ===================================================== */

  _todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  _ensureToday() {
    const today = this._todayStr();
    if (this._state.todayDate !== today) {
      this._state.todayDate = today;
      this._state.todayCompleted = 0;
    }
  }

  /* =====================================================
     Karma Award
  ===================================================== */

  /**
   * Award karma points for completing a task
   * @param {number} priority - 1-4
   * @param {object} [options] - { x, y } for float animation position
   * @returns {number} points awarded
   */
  awardPoints(priority, options = {}) {
    const pts = this.pointsMap[priority] || 5;
    this._state.karma += pts;
    this._state.totalCompleted++;

    this._ensureToday();
    this._state.todayCompleted++;
    this._save();

    // Show float animation
    this._showKarmaFloat(`+${pts} pts`, options.x, options.y);

    // Update streak
    this.updateStreak();

    // Update sidebar display
    this._updateUI();

    return pts;
  }

  /**
   * Apply penalty for overdue tasks
   * @param {string[]} overdueTaskIds
   */
  applyOverduePenalty(overdueTaskIds) {
    const today = this._todayStr();
    overdueTaskIds.forEach(id => {
      const task = taskManager.getById(id);
      if (!task || !task.dueDate) return;
      if (this._state.penaltiesApplied.includes(id + today)) return;

      const due = new Date(task.dueDate);
      const now = new Date();
      const daysOverdue = Math.floor((now - due) / 86400000);

      if (daysOverdue >= 4) {
        const penalty = 5;
        this._state.karma = Math.max(0, this._state.karma - penalty);
        this._state.penaltiesApplied.push(id + today);
        // Keep penalty log from growing indefinitely
        if (this._state.penaltiesApplied.length > 200) {
          this._state.penaltiesApplied = this._state.penaltiesApplied.slice(-100);
        }
      }
    });
    this._save();
    this._updateUI();
  }

  /* =====================================================
     Streak
  ===================================================== */

  /**
   * Update daily streak based on today's completions
   */
  updateStreak() {
    this._ensureToday();
    const today = this._todayStr();

    if (this._state.todayCompleted >= this.dailyGoal) {
      if (this._state.lastStreakDate === null) {
        this._state.streak = 1;
        this._state.lastStreakDate = today;
      } else {
        const lastDate = new Date(this._state.lastStreakDate);
        const todayDate = new Date(today);
        const diff = Math.round((todayDate - lastDate) / 86400000);
        if (diff === 0) {
          // Same day — already counted
        } else if (diff === 1) {
          // Consecutive day
          this._state.streak++;
          this._state.lastStreakDate = today;
        } else {
          // Streak broken
          this._state.streak = 1;
          this._state.lastStreakDate = today;
        }
      }
      this._save();
    }
  }

  /* =====================================================
     Level Calculation
  ===================================================== */

  /**
   * Get current level name from karma
   * @param {number} [karma] - defaults to stored karma
   * @returns {string}
   */
  calculateLevel(karma = this._state.karma) {
    let level = this.levels[0];
    for (const l of this.levels) {
      if (karma >= l.min) level = l;
      else break;
    }
    return level.name;
  }

  /**
   * Get progress to next level (0–1)
   * @param {number} [karma]
   * @returns {number}
   */
  calculateLevelProgress(karma = this._state.karma) {
    let current = this.levels[0];
    let next = null;
    for (let i = 0; i < this.levels.length; i++) {
      if (karma >= this.levels[i].min) {
        current = this.levels[i];
        next = this.levels[i + 1] || null;
      }
    }
    if (!next) return 1;
    const range = next.min - current.min;
    const progress = karma - current.min;
    return Math.min(1, progress / range);
  }

  /* =====================================================
     Stats
  ===================================================== */

  /**
   * Get all gamification stats
   * @returns {object}
   */
  getStats() {
    this._ensureToday();
    return {
      karma: this._state.karma,
      streak: this._state.streak,
      level: this.calculateLevel(),
      levelProgress: this.calculateLevelProgress(),
      totalCompleted: this._state.totalCompleted,
      todayCompleted: this._state.todayCompleted,
      dailyGoal: this.dailyGoal,
      dailyGoalMet: this._state.todayCompleted >= this.dailyGoal
    };
  }

  /* =====================================================
     UI Updates
  ===================================================== */

  _updateUI() {
    const stats = this.getStats();

    const levelEl = document.getElementById('karma-level');
    const pointsEl = document.getElementById('karma-points');
    const barEl = document.getElementById('karma-bar-fill');
    const streakEl = document.getElementById('streak-count');

    if (levelEl) levelEl.textContent = stats.level;
    if (pointsEl) pointsEl.textContent = `${stats.karma} pts`;
    if (barEl) barEl.style.width = `${stats.levelProgress * 100}%`;
    if (streakEl) streakEl.textContent = `${stats.streak} day streak`;
  }

  /* =====================================================
     Float Animation
  ===================================================== */

  /**
   * Show floating "+N pts" animation
   * @param {string} text
   * @param {number} [x] - page X position (defaults to center)
   * @param {number} [y] - page Y position (defaults to center)
   */
  _showKarmaFloat(text, x, y) {
    const container = document.getElementById('karma-floats');
    if (!container) return;

    const el = document.createElement('div');
    el.className = 'karma-float';
    el.textContent = text;

    const posX = x !== undefined ? x : window.innerWidth / 2;
    const posY = y !== undefined ? y : window.innerHeight / 2;

    el.style.left = `${posX - 30}px`;
    el.style.top = `${posY - 20}px`;

    container.appendChild(el);
    setTimeout(() => el.remove(), 1600);
  }

  /**
   * Initialize UI on load
   */
  init() {
    this._updateUI();

    // Apply overdue penalties
    const overdueTasks = taskManager.getOverdue();
    if (overdueTasks.length > 0) {
      this.applyOverduePenalty(overdueTasks.map(t => t.id));
    }
  }
}

// Singleton
const gamification = new GamificationManager();
