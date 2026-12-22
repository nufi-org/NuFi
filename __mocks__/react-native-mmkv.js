const createInMemoryStore = () => {
  const store = new Map();
  return {
    getString: (key) => store.get(key),
    getNumber: (key) => {
      const value = store.get(key);
      return typeof value === "number" ? value : undefined;
    },
    getBoolean: (key) => {
      const value = store.get(key);
      return typeof value === "boolean" ? value : undefined;
    },
    getAllKeys: () => Array.from(store.keys()),
    contains: (key) => store.has(key),
    set: (key, value) => {
      store.set(key, value);
    },
    remove: (key) => {
      store.delete(key);
    },
    delete: (key) => {
      store.delete(key);
    },
    clearAll: () => {
      store.clear();
    },
  };
};

module.exports = {
  createMMKV: jest.fn(() => createInMemoryStore()),
  MMKV: jest.fn(() => createInMemoryStore()),
};
