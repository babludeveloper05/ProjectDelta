import { createSignal, For } from "solid-js";
import { JSX } from "@solidjs/web";

const App = (window as any).App;

export interface CommunityPreviewProps {
  onClose?: () => void;
  class?: string;
}

export default function CommunityPreview(props: CommunityPreviewProps) {
  const [entries, setEntries] = createSignal<string[]>([]);
  const [active, setActive] = createSignal<string | null>(null);
  const [open, setOpen] = createSignal(true);

  const refresh = () => {
    try {
      const names = typeof App?.listRegistered === "function"
        ? App.listRegistered()
        : [];
      setEntries(names);
    } catch (e) {
      setEntries([]);
    }
  };

  const close = () => {
    setOpen(false);
    props.onClose?.();
  };

  // Eagerly populate entries on first render (components already registered by bootstrap)
  refresh();

  if (!open()) return null;

  const renderTarget = (name: string) => {
    const cmp = App?.get?.(name);
    if (!cmp) return null;
    try {
      return cmp();
    } catch (e) {
      return `Error rendering ${name}`;
    }
  };

  return (
    <aside
      class={`community-preview fixed bottom-4 right-4 z-50 w-80 max-w-[90vw] bg-[var(--color-surface-elevated)] border border-[var(--color-border)] rounded-lg p-4 shadow-lg ${props.class ?? ""}`}
      role="complementary"
      aria-label="Community components preview"
    >
      <header class="flex items-center justify-between mb-3">
        <h2 class="text-sm font-semibold text-[var(--color-text)]">Community Preview</h2>
        <button
          onClick={close}
          aria-label="Close preview"
          class="min-h-[32px] min-w-[32px] rounded-md text-[var(--color-text-muted)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
        >
          ✕
        </button>
      </header>

      <button
        onClick={refresh}
        class="mb-3 w-full min-h-[40px] rounded-md text-sm bg-[var(--color-surface)] text-[var(--color-text)] border border-[var(--color-border)] hover:bg-[var(--color-surface-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
      >
        Refresh registry
      </button>

      <ul class="flex flex-col gap-2 max-h-60 overflow-auto">
        <For each={entries()}>
          {(name) => (
            <li>
              <button
                onClick={() => setActive(name)}
                class="w-full text-left min-h-[40px] px-3 rounded-md text-sm bg-[var(--color-surface)] text-[var(--color-text)] border border-[var(--color-border)] hover:bg-[var(--color-surface-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
              >
                {name}
              </button>
              {active() === name && (
                <div class="mt-2 p-2 rounded-md bg-[var(--color-surface)] border border-[var(--color-border)]">
                  {renderTarget(name)}
                </div>
              )}
            </li>
          )}
        </For>
        {entries().length === 0 && (
          <li class="text-xs text-[var(--color-text-muted)]">No components registered. Click Refresh.</li>
        )}
      </ul>
    </aside>
  );
}