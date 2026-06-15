/**
 * NLPParser — Natural Language task input parser
 * Extracts: title, due date, priority, project, labels, recurrence
 */
class NLPParser {
  constructor() {
    // Priority patterns
    this.priorityPatterns = [
      { re: /\bp1\b/i, value: 1 },
      { re: /\bp2\b/i, value: 2 },
      { re: /\bp3\b/i, value: 3 },
      { re: /\bp4\b/i, value: 4 },
      { re: /!1\b/, value: 1 },
      { re: /!2\b/, value: 2 },
      { re: /!3\b/, value: 3 },
      { re: /!4\b/, value: 4 },
      { re: /!important\b/i, value: 1 },
      { re: /!urgent\b/i, value: 1 },
      { re: /!high\b/i, value: 2 },
    ];

    // Recurrence patterns
    this.recurrencePatterns = [
      { re: /every\s+day\b/i, value: 'daily', label: 'Every day' },
      { re: /every\s+morning\b/i, value: 'daily', label: 'Every day' },
      { re: /daily\b/i, value: 'daily', label: 'Every day' },
      { re: /every\s+week\b/i, value: 'weekly', label: 'Every week' },
      { re: /weekly\b/i, value: 'weekly', label: 'Every week' },
      { re: /every\s+month\b/i, value: 'monthly', label: 'Every month' },
      { re: /monthly\b/i, value: 'monthly', label: 'Every month' },
      { re: /every\s+monday\b/i, value: 'weekly-mon', label: 'Every Monday' },
      { re: /every\s+tuesday\b/i, value: 'weekly-tue', label: 'Every Tuesday' },
      { re: /every\s+wednesday\b/i, value: 'weekly-wed', label: 'Every Wednesday' },
      { re: /every\s+thursday\b/i, value: 'weekly-thu', label: 'Every Thursday' },
      { re: /every\s+friday\b/i, value: 'weekly-fri', label: 'Every Friday' },
      { re: /every\s+saturday\b/i, value: 'weekly-sat', label: 'Every Saturday' },
      { re: /every\s+sunday\b/i, value: 'weekly-sun', label: 'Every Sunday' },
      { re: /every\s+weekday\b/i, value: 'weekdays', label: 'Every weekday' },
      { re: /every\s+weekend\b/i, value: 'weekends', label: 'Every weekend' },
    ];

    // Month names for date parsing
    this.months = {
      jan: 0, january: 0,
      feb: 1, february: 1,
      mar: 2, march: 2,
      apr: 3, april: 3,
      may: 4,
      jun: 5, june: 5,
      jul: 6, july: 6,
      aug: 7, august: 7,
      sep: 8, september: 8,
      oct: 9, october: 9,
      nov: 10, november: 10,
      dec: 11, december: 11
    };

    this.weekdays = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
      sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
  }

  /**
   * Parse a natural language task input string
   * @param {string} input - Raw input text
   * @returns {{ title, dueDate, priority, project, labels, recurrence, rawTokensRemoved }}
   */
  parse(input) {
    let text = input.trim();
    const result = {
      title: '',
      dueDate: null,
      priority: 4,
      project: null,
      labels: [],
      recurrence: null
    };

    const removals = []; // track what to remove from title

    // Extract project: #ProjectName
    const projectMatch = text.match(/#([a-zA-Z0-9_\-]+)/);
    if (projectMatch) {
      result.project = projectMatch[1];
      text = text.replace(projectMatch[0], '');
    }

    // Extract labels: @label
    const labelMatches = [...text.matchAll(/@([a-zA-Z0-9_\-]+)/g)];
    labelMatches.forEach(m => {
      result.labels.push(m[1]);
      text = text.replace(m[0], '');
    });

    // Extract priority
    for (const pp of this.priorityPatterns) {
      if (pp.re.test(text)) {
        result.priority = pp.value;
        text = text.replace(pp.re, '');
        break;
      }
    }

    // Extract recurrence
    for (const rp of this.recurrencePatterns) {
      if (rp.re.test(text)) {
        result.recurrence = { value: rp.value, label: rp.label };
        text = text.replace(rp.re, '');
        break;
      }
    }

    // Extract due date
    const { date, remaining } = this._parseDate(text);
    result.dueDate = date;
    text = remaining;

    // Clean up title
    result.title = text.replace(/\s+/g, ' ').trim();

    return result;
  }

  /**
   * Parse date expressions from text
   * @param {string} text
   * @returns {{ date: Date|null, remaining: string }}
   */
  _parseDate(text) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const patterns = [
      // "today"
      {
        re: /\btoday\b/i,
        resolve: () => today
      },
      // "tomorrow"
      {
        re: /\btomorrow\b/i,
        resolve: () => new Date(today.getTime() + 86400000)
      },
      // "yesterday"
      {
        re: /\byesterday\b/i,
        resolve: () => new Date(today.getTime() - 86400000)
      },
      // "next week"
      {
        re: /\bnext\s+week\b/i,
        resolve: () => new Date(today.getTime() + 7 * 86400000)
      },
      // "next month"
      {
        re: /\bnext\s+month\b/i,
        resolve: () => {
          const d = new Date(today);
          d.setMonth(d.getMonth() + 1);
          return d;
        }
      },
      // "end of month"
      {
        re: /\bend\s+of\s+month\b/i,
        resolve: () => {
          const d = new Date(today.getFullYear(), today.getMonth() + 1, 0);
          return d;
        }
      },
      // "end of year"
      {
        re: /\bend\s+of\s+year\b/i,
        resolve: () => new Date(today.getFullYear(), 11, 31)
      },
      // "in X days/weeks/months"
      {
        re: /\bin\s+(\d+)\s+(day|days|week|weeks|month|months)\b/i,
        resolve: (m) => {
          const n = parseInt(m[1]);
          const unit = m[2].toLowerCase();
          const d = new Date(today);
          if (unit.startsWith('day')) d.setDate(d.getDate() + n);
          else if (unit.startsWith('week')) d.setDate(d.getDate() + n * 7);
          else d.setMonth(d.getMonth() + n);
          return d;
        }
      },
      // "next monday/tuesday/..."
      {
        re: /\bnext\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
        resolve: (m) => {
          const targetDay = this.weekdays[m[1].toLowerCase()];
          const d = new Date(today);
          const diff = (targetDay - d.getDay() + 7) % 7 || 7;
          d.setDate(d.getDate() + diff);
          return d;
        }
      },
      // "this monday/tuesday/..."
      {
        re: /\bthis\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i,
        resolve: (m) => {
          const targetDay = this.weekdays[m[1].toLowerCase()];
          const d = new Date(today);
          const diff = (targetDay - d.getDay() + 7) % 7;
          d.setDate(d.getDate() + diff);
          return d;
        }
      },
      // bare weekday name (monday, tue, etc.) — assume next occurrence
      {
        re: /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/i,
        resolve: (m) => {
          const targetDay = this.weekdays[m[1].toLowerCase()];
          const d = new Date(today);
          const diff = (targetDay - d.getDay() + 7) % 7 || 7;
          d.setDate(d.getDate() + diff);
          return d;
        }
      },
      // "jan 15" / "january 15" / "jan 15 2027"
      {
        re: /\b(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)\s+(\d{1,2})(?:\s+(\d{4}))?\b/i,
        resolve: (m) => {
          const month = this.months[m[1].toLowerCase()];
          const day = parseInt(m[2]);
          const year = m[3] ? parseInt(m[3]) : today.getFullYear();
          const d = new Date(year, month, day);
          // If date has passed this year and no year specified, assume next year
          if (!m[3] && d < today) d.setFullYear(year + 1);
          return d;
        }
      },
      // "15 jan" / "15 january"
      {
        re: /\b(\d{1,2})\s+(jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|september|oct|october|nov|november|dec|december)\b/i,
        resolve: (m) => {
          const month = this.months[m[2].toLowerCase()];
          const day = parseInt(m[1]);
          const year = today.getFullYear();
          const d = new Date(year, month, day);
          if (d < today) d.setFullYear(year + 1);
          return d;
        }
      },
      // MM/DD or MM/DD/YYYY
      {
        re: /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/,
        resolve: (m) => {
          const month = parseInt(m[1]) - 1;
          const day = parseInt(m[2]);
          const year = m[3] ? (m[3].length === 2 ? 2000 + parseInt(m[3]) : parseInt(m[3])) : today.getFullYear();
          const d = new Date(year, month, day);
          if (!m[3] && d < today) d.setFullYear(year + 1);
          return d;
        }
      }
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern.re);
      if (match) {
        const date = pattern.resolve(match);
        if (date && !isNaN(date.getTime())) {
          const remaining = text.replace(match[0], '').replace(/\s+/g, ' ').trim();
          return { date, remaining };
        }
      }
    }

    return { date: null, remaining: text };
  }

  /**
   * Format a date for display in NLP chips
   * @param {Date} date
   * @returns {string}
   */
  formatDateLabel(date) {
    if (!date) return '';
    const today = new Date();
    const tomorrow = new Date(today.getTime() + 86400000);
    const t = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

    if (t(date) === t(today)) return 'Today';
    if (t(date) === t(tomorrow)) return 'Tomorrow';

    const diff = Math.round((date - today) / 86400000);
    if (diff > 1 && diff <= 7) {
      return date.toLocaleDateString('en-US', { weekday: 'long' });
    }

    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  /**
   * Get chips array for UI display
   * @param {object} parsed - result of parse()
   * @returns {Array<{type, label}>}
   */
  getChips(parsed) {
    const chips = [];
    if (parsed.dueDate) {
      chips.push({ type: 'date', label: this.formatDateLabel(parsed.dueDate), icon: '📅' });
    }
    if (parsed.priority && parsed.priority < 4) {
      const labels = { 1: 'P1 — Urgent', 2: 'P2 — High', 3: 'P3 — Medium' };
      chips.push({ type: 'priority', label: labels[parsed.priority] || `P${parsed.priority}`, icon: '🔴' });
    }
    if (parsed.project) {
      chips.push({ type: 'project', label: `#${parsed.project}`, icon: '📁' });
    }
    parsed.labels.forEach(l => {
      chips.push({ type: 'label', label: `@${l}`, icon: '🏷️' });
    });
    if (parsed.recurrence) {
      chips.push({ type: 'recurrence', label: parsed.recurrence.label, icon: '🔁' });
    }
    return chips;
  }
}

// Singleton
const nlpParser = new NLPParser();
