import { inspect } from '../src/inspect.js';
self.onmessage = ({ data }) => self.postMessage(inspect(new Uint8Array(data)));
