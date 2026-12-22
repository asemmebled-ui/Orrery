import { findAll, type Ask } from './finder'
self.onmessage = (e: MessageEvent<Ask>) => { try { self.postMessage({ ok: findAll(e.data) }) } catch (x) { self.postMessage({ error: String(x) }) } }
