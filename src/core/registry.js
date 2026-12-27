export const registry = new Map();

window.App = {
  // Core component registration (existing)
  register: (name, component) => {
    registry.set(name, component);
    console.log(`[Core] Registered component: ${name}`);
  },
  get: (name) => {
    return registry.get(name);
  },

  // Media subsystem — provider registry
  Media: {
    registry: new Map(),

    registerProvider(type, logic) {
      this.registry.set(type, logic);
      console.log(`[Media] Registered provider: ${type}`);
    },

    getProvider(type) {
      return this.registry.get(type);
    },
  },
};
