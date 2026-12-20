import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Attach session cookies and CSRF header automatically to same-origin /api/ calls
// Guarded with Object.defineProperty because some browsers/sandboxes expose window.fetch as getter-only.
try {
  const nativeFetch = window.fetch.bind(window);
  const wrappedFetch: typeof window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
    const isLocalApi =
      urlStr.startsWith('/api/') ||
      urlStr === '/api' ||
      urlStr.startsWith(`${window.location.origin}/api/`);

    if (!isLocalApi) {
      return nativeFetch(input, init);
    }

    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has('X-Requested-With')) {
      headers.set('X-Requested-With', 'MLStudioAI');
    }
    return nativeFetch(input, {
      ...init,
      credentials: init?.credentials ?? 'include',
      headers,
    });
  };

  const descriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
  if (!descriptor || descriptor.writable) {
    Object.defineProperty(window, 'fetch', {
      value: wrappedFetch,
      writable: true,
      configurable: true,
    });
  } else if (descriptor.configurable) {
    Object.defineProperty(window, 'fetch', {
      get: () => wrappedFetch,
      configurable: true,
    });
  }
} catch {
  // Same-origin browser requests still send cookies and Origin header automatically for CSRF checks.
}

createRoot(document.getElementById('root')!).render(<App />);
