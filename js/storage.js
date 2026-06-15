/**
 * StorageManager — LocalStorage abstraction with JSON auto-serialization
 */
class StorageManager {
  constructor() {
    this.prefix = 'taskflow_';
    this.keys = {
      tasks: 'tasks',
      projects: 'projects',
      labels: 'labels',
      settings: 'settings',
      karma: 'karma',
      habits: 'habits',
      initialized: 'initialized'
    };
  }

  /**
   * Save data to localStorage
   * @param {string} key - Storage key (without prefix)
   * @param {*} data - Data to serialize and store
   */
  save(key, data) {
    try {
      const serialized = JSON.stringify(data);
      localStorage.setItem(this.prefix + key, serialized);
      return true;
    } catch (err) {
      console.error(`[StorageManager] Failed to save key "${key}":`, err);
      return false;
    }
  }

  /**
   * Load data from localStorage
   * @param {string} key - Storage key (without prefix)
   * @param {*} defaultValue - Returned if key is missing or invalid
   */
  load(key, defaultValue = null) {
    try {
      const raw = localStorage.getItem(this.prefix + key);
      if (raw === null) return defaultValue;
      return JSON.parse(raw);
    } catch (err) {
      console.error(`[StorageManager] Failed to load key "${key}":`, err);
      return defaultValue;
    }
  }

  /**
   * Remove a key from localStorage
   * @param {string} key - Storage key (without prefix)
   */
  remove(key) {
    try {
      localStorage.removeItem(this.prefix + key);
      return true;
    } catch (err) {
      console.error(`[StorageManager] Failed to remove key "${key}":`, err);
      return false;
    }
  }

  /**
   * Check if a key exists
   * @param {string} key - Storage key (without prefix)
   */
  has(key) {
    return localStorage.getItem(this.prefix + key) !== null;
  }

  /**
   * Clear all app storage
   */
  clearAll() {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(this.prefix)) keysToRemove.push(k);
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  }

  /**
   * Get storage usage info
   */
  getInfo() {
    let totalSize = 0;
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(this.prefix)) {
        const val = localStorage.getItem(k) || '';
        totalSize += k.length + val.length;
        keys.push(k.replace(this.prefix, ''));
      }
    }
    return { keys, totalSize, totalSizeKB: (totalSize / 1024).toFixed(2) };
  }
}

// Singleton
const storage = new StorageManager();
