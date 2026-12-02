// The wedding currently selected in the header.
import * as store from './store.js';
import { ui } from './state.js';

export const current = () => store.ctx(ui.cur);
