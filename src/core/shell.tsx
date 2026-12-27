import { render } from "@solidjs/web";
import { createSignal, createMemo, createEffect } from "solid-js";
import { createRouter, defineRoutes, useRouteMatches } from "@solidjs/router";
import CommunityPreview from "./components/CommunityPreview";

// 1. Reactive Registries
const [routes, setRoutes] = createSignal<any[]>([]);
const [registry, setRegistry] = createSignal<Record<string, any>>({});
const [debugOpen, setDebugOpen] = createSignal(false);
const [manifestDebug, setManifestDebug] = createSignal(false);

// 2. The Global API (Exposed to Community)
(window as any).App = (window as any).App || {};
(window as any).App.register = (name: string, component: any) => {
  setRegistry(prev => ({ ...prev, [name]: component }));
  console.log(`[Core] Registered component: ${name}`);
};
(window as any).App.get = (name: string) => registry()[name];
(window as any).App.listRegistered = () => Object.keys(registry());
(window as any).App.html = (strings: TemplateStringsArray, ...values: any[]) => {
  let markup = strings[0];
  for (let i = 0; i < values.length; i++) {
    markup += String(values[i] ?? "") + strings[i + 1];
  }
  const template = document.createElement("template");
  template.innerHTML = markup.trim();
  return template.content.cloneNode(true);
};

// 3. The Dynamic Page Loader
const DynamicPage = (props: { componentName: string }) => {
  return createMemo(() => {
    const Component = registry()[props.componentName];
    return Component ? Component() : createComponent("div", { children: `Component ${props.componentName} not found` });
  });
};

// 4. The Shell Component — dynamic routing using createRouter + defineRoutes
const Shell = () => {
  // Build route definitions from the manifest routes signal
  const routeDefs = defineRoutes(
    routes().map((r: any) => ({
      path: r.path,
      component: () => <DynamicPage componentName={r.component} />,
    }))
  );
  const Router = createRouter({ routes: routeDefs, base: import.meta.env.BASE_URL });
  const preview = manifestDebug() ? <CommunityPreview onClose={() => setDebugOpen(false)} /> : null;
  return (
    <>
      <Router>{(rp: any) => rp.children}</Router>
      {preview}
    </>
  );
};

// 5. Bootstrap function
export async function bootstrap() {
  const loader = await import("./loader.js");
  const manifest = await loader.bootstrap();

  // Map the routes from the manifest
  setRoutes(manifest.routes || []);
  setManifestDebug(Boolean((manifest as any).debug));

  // Render the Shell
  const rootEl = document.getElementById("root");
  if (!rootEl) throw new Error("Root element #root not found");
  render(() => <Shell />, rootEl);

  return manifest;
}

// Expose bootstrap globally for main.tsx
(window as any).App.bootstrap = bootstrap;

// Helper for createComponent (not exported by solid-js directly in this version)
function createComponent(tag: any, props: any): any {
  if (typeof tag === "string") {
    const el = document.createElement(tag);
    if (props && props.children) {
      if (typeof props.children === "string") {
        el.textContent = props.children;
      } else if (Array.isArray(props.children)) {
        props.children.forEach((c: any) => el.appendChild(c));
      } else {
        el.appendChild(props.children);
      }
    }
    return el;
  }
  return tag(props);
}