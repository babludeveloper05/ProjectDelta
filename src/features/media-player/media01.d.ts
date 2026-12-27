export interface Media01Function {
  (scope?: Document | Element): void
  cleanups?: WeakMap<Element, () => void>
}

export const media01: Media01Function
