/**
 * PomodoroTimer — Floating focus timer widget
 * Work: 25min, Short break: 5min, Long break: 15min
 */
class PomodoroTimer {
  constructor() {
    // Config (seconds)
    this.config = {
      work: 25 * 60,
      shortBreak: 5 * 60,
      longBreak: 15 * 60,
      sessionsBeforeLong: 4
    };

    this.state = 'idle'; // idle | working | break | long-break
    this.remaining = this.config.work;
    this.total = this.config.work;
    this.sessionCount = 0;
    this.interval = null;
    this.focusTaskId = null;
    this.focusTaskTitle = 'No task selected';
    this.sessionStartTime = null;

    // Audio context (lazy init)
    this._audioCtx = null;
  }

  /* =====================================================
     Initialization
  ===================================================== */

  init() {
    this._bindUI();
    this._render();
  }

  _bindUI() {
    const playBtn = document.getElementById('pomo-play');
    const skipBtn = document.getElementById('pomo-skip');
    const resetBtn = document.getElementById('pomo-reset');
    const minimizeBtn = document.getElementById('pomo-minimize');

    if (playBtn) playBtn.addEventListener('click', () => this.toggle());
    if (skipBtn) skipBtn.addEventListener('click', () => this.skip());
    if (resetBtn) resetBtn.addEventListener('click', () => this.reset());
    if (minimizeBtn) {
      minimizeBtn.addEventListener('click', () => {
        const widget = document.getElementById('pomodoro-widget');
        if (widget) widget.classList.toggle('minimized');
      });
    }
  }

  /* =====================================================
     Timer Controls
  ===================================================== */

  /**
   * Start or pause the timer
   */
  toggle() {
    if (this.state === 'idle') {
      this._startWork();
    } else if (this.state === 'working' || this.state === 'break' || this.state === 'long-break') {
      if (this.interval) {
        this._pause();
      } else {
        this._resume();
      }
    }
  }

  /**
   * Skip current session (go to next)
   */
  skip() {
    this._clearInterval();
    this._accumulateFocusTime();
    if (this.state === 'working') {
      this.sessionCount++;
      this._startBreak();
    } else {
      this._startWork();
    }
  }

  /**
   * Reset timer to idle
   */
  reset() {
    this._clearInterval();
    this._accumulateFocusTime();
    this.state = 'idle';
    this.remaining = this.config.work;
    this.total = this.config.work;
    this._render();
    this._updateWidget();
  }

  /**
   * Attach a task to focus on
   * @param {string} taskId
   * @param {string} title
   */
  setFocusTask(taskId, title) {
    this.focusTaskId = taskId;
    this.focusTaskTitle = title || 'No task selected';
    const label = document.getElementById('pomo-task-label');
    if (label) label.textContent = this.focusTaskTitle;
    // Show notification
    if (window.app) app.showToast(`Focusing on: ${title}`, 'info');
  }

  /* =====================================================
     Private Timer Logic
  ===================================================== */

  _startWork() {
    this.state = 'working';
    this.remaining = this.config.work;
    this.total = this.config.work;
    this.sessionStartTime = Date.now();
    this._tick();
    this.interval = setInterval(() => this._tick(), 1000);
    this._updateWidget();
    this._setBreakMode(false);
  }

  _startBreak() {
    const isLong = this.sessionCount > 0 && this.sessionCount % this.config.sessionsBeforeLong === 0;
    this.state = isLong ? 'long-break' : 'break';
    this.remaining = isLong ? this.config.longBreak : this.config.shortBreak;
    this.total = this.remaining;
    this.sessionStartTime = null;
    this._tick();
    this.interval = setInterval(() => this._tick(), 1000);
    this._updateWidget();
    this._setBreakMode(true);
    this._playSound('break');
  }

  _pause() {
    this._accumulateFocusTime();
    this._clearInterval();
    this._render();
    this._updatePlayPauseIcon(false);
  }

  _resume() {
    if (this.state === 'working') this.sessionStartTime = Date.now();
    this.interval = setInterval(() => this._tick(), 1000);
    this._updatePlayPauseIcon(true);
  }

  _tick() {
    if (this.remaining <= 0) {
      this._clearInterval();
      if (this.state === 'working') {
        this.sessionCount++;
        this._accumulateFocusTime();
        this._playSound('work-done');
        if (window.app) app.showToast(`Focus session complete! Time for a break.`, 'success');
        this._startBreak();
      } else {
        this._playSound('break-done');
        if (window.app) app.showToast('Break over. Ready to focus?', 'info');
        this.state = 'idle';
        this.remaining = this.config.work;
        this.total = this.config.work;
        this._setBreakMode(false);
        this._render();
        this._updateWidget();
      }
      return;
    }
    this.remaining--;
    this._render();
  }

  _clearInterval() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  _accumulateFocusTime() {
    if (this.focusTaskId && this.state === 'working' && this.sessionStartTime) {
      const elapsed = Math.round((Date.now() - this.sessionStartTime) / 1000);
      if (elapsed > 5) {
        taskManager.addFocusTime(this.focusTaskId, elapsed);
      }
      this.sessionStartTime = null;
    }
  }

  /* =====================================================
     Render
  ===================================================== */

  _render() {
    const timeEl = document.getElementById('pomo-time');
    if (!timeEl) return;

    const mins = Math.floor(this.remaining / 60);
    const secs = this.remaining % 60;
    timeEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    // Ring progress
    const ring = document.getElementById('pomo-ring-fill');
    if (ring) {
      const circumference = 2 * Math.PI * 50;
      const progress = 1 - (this.remaining / this.total);
      const offset = circumference * (1 - progress);
      ring.style.strokeDashoffset = offset;
      ring.setAttribute('stroke-dasharray', circumference);
    }

    // Session dots
    const dotsContainer = document.getElementById('pomo-sessions');
    if (dotsContainer) {
      const totalDots = this.config.sessionsBeforeLong;
      dotsContainer.innerHTML = '';
      for (let i = 0; i < totalDots; i++) {
        const dot = document.createElement('span');
        dot.className = 'pomo-dot';
        if (i < this.sessionCount % totalDots) {
          dot.classList.add('pomo-dot--filled');
        } else if (this.state !== 'working' && this.state !== 'idle' && i === this.sessionCount % totalDots) {
          dot.classList.add('pomo-dot--break');
        } else {
          dot.classList.add('pomo-dot--empty');
        }
        dotsContainer.appendChild(dot);
      }
    }

    this._updatePlayPauseIcon(!!this.interval);
  }

  _updateWidget() {
    const stateLabel = document.getElementById('pomo-state-label');
    if (!stateLabel) return;
    const labels = {
      idle: 'Focus',
      working: 'Focus',
      break: 'Short Break',
      'long-break': 'Long Break'
    };
    stateLabel.textContent = labels[this.state] || 'Focus';
  }

  _updatePlayPauseIcon(playing) {
    const playIcon = document.getElementById('pomo-play-icon');
    const pauseIcon = document.getElementById('pomo-pause-icon');
    if (playIcon) playIcon.style.display = playing ? 'none' : 'block';
    if (pauseIcon) pauseIcon.style.display = playing ? 'block' : 'none';
  }

  _setBreakMode(isBreak) {
    const widget = document.getElementById('pomodoro-widget');
    if (!widget) return;
    if (isBreak) widget.classList.add('break-mode');
    else widget.classList.remove('break-mode');
  }

  /* =====================================================
     Audio (Web Audio API — no external files)
  ===================================================== */

  _getAudioContext() {
    if (!this._audioCtx) {
      try {
        this._audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (e) {
        // Audio not supported
      }
    }
    return this._audioCtx;
  }

  /**
   * Play a simple beep tone
   * @param {'work-done'|'break-done'|'break'} type
   */
  _playSound(type) {
    const ctx = this._getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const sequences = {
        'work-done': [
          { freq: 523.25, start: 0, dur: 0.15 },    // C5
          { freq: 659.25, start: 0.18, dur: 0.15 },  // E5
          { freq: 783.99, start: 0.36, dur: 0.25 },  // G5
        ],
        'break-done': [
          { freq: 783.99, start: 0, dur: 0.15 },     // G5
          { freq: 659.25, start: 0.18, dur: 0.15 },  // E5
          { freq: 523.25, start: 0.36, dur: 0.25 },  // C5
        ],
        'break': [
          { freq: 440, start: 0, dur: 0.1 },
          { freq: 550, start: 0.12, dur: 0.2 },
        ]
      };

      const seq = sequences[type] || sequences['work-done'];
      seq.forEach(({ freq, start, dur }) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0, now + start);
        gain.gain.linearRampToValueAtTime(0.3, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.05);
      });
    } catch (e) {
      // Ignore audio errors
    }
  }

  /* =====================================================
     Public Getters
  ===================================================== */

  getState() {
    return {
      state: this.state,
      remaining: this.remaining,
      total: this.total,
      sessionCount: this.sessionCount,
      focusTaskId: this.focusTaskId,
      isRunning: !!this.interval
    };
  }
}

// Singleton
const pomodoro = new PomodoroTimer();
