/**
 * 极简 Chrome DevTools Protocol 驱动，用于没有 Playwright 的环境里做浏览器验收。
 * 依赖 Node 22+ 自带的 WebSocket 与 fetch。
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setMaxListeners } from 'node:events';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class CdpBrowser {
  constructor(ws, debugPort) {
    this.ws = ws;
    this.debugPort = debugPort;
    this.nextId = 1;
    this.pending = new Map();
    this.pages = [];
    this.ws.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.id) {
        const entry = this.pending.get(message.id);
        if (!entry) return;
        this.pending.delete(message.id);
        if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message}`));
        else entry.resolve(message.result || {});
      }
    });
    this.ws.addEventListener('close', () => {
      for (const entry of this.pending.values()) entry.reject(new Error('CDP connection closed'));
      this.pending.clear();
    });
  }

  static async connect({ debugPort = 9333 } = {}) {
    let lastError = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`);
        const version = await response.json();
        const ws = new WebSocket(version.webSocketDebuggerUrl);
        setMaxListeners(100, ws);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', resolve, { once: true });
          ws.addEventListener('error', reject, { once: true });
        });
        return new CdpBrowser(ws, debugPort);
      } catch (error) {
        lastError = error;
        await sleep(250);
      }
    }
    throw lastError || new Error('Could not connect to Chrome');
  }

  async send(method, params = {}, sessionId = undefined) {
    const id = this.nextId;
    this.nextId += 1;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    const pending = new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
    });
    this.ws.send(JSON.stringify(message));
    return pending;
  }

  async newPage({
    width = 390,
    height = 844,
    deviceScaleFactor = 1,
    mobile = true,
    context = null,
    userAgent = null,
  } = {}) {
    let browserContextId = context;
    if (!browserContextId) {
      const created = await this.send('Target.createBrowserContext', { disposeOnDetach: false });
      browserContextId = created.browserContextId;
    }
    const target = await this.send('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
      width,
      height,
    });
    const attached = await this.send('Target.attachToTarget', {
      targetId: target.targetId,
      flatten: true,
    });
    const page = new CdpPage(this, attached.sessionId, target.targetId, browserContextId);
    this.pages.push(page);
    await page.init({ width, height, deviceScaleFactor, mobile, userAgent });
    return page;
  }

  async close() {
    for (const page of this.pages) {
      try {
        await page.close();
      } catch {
        /* ignore */
      }
    }
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

export class CdpPage {
  constructor(browser, sessionId, targetId, browserContextId) {
    this.browser = browser;
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.browserContextId = browserContextId;
    this.events = [];
    this.consoleErrors = [];
    this.waiters = new Set();
    this.nextEventId = 1;
    browser.ws.addEventListener('message', (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      if (message.sessionId !== this.sessionId || !message.method) return;
      this.events.push({ id: this.nextEventId, method: message.method, params: message.params });
      this.nextEventId += 1;
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails;
        this.consoleErrors.push(details.exception?.description || details.text || 'Runtime exception');
      }
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
        this.consoleErrors.push(message.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' '));
      }
      if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
        this.consoleErrors.push(message.params.entry.text);
      }
      for (const waiter of [...this.waiters]) waiter();
    });
  }

  async init({ width, height, deviceScaleFactor, mobile, userAgent }) {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Log.enable');
    await this.setViewport({ width, height, deviceScaleFactor, mobile, userAgent });
    await this.setTouch(mobile);
  }

  send(method, params = {}) {
    return this.browser.send(method, params, this.sessionId);
  }

  async setViewport({ width, height, deviceScaleFactor = 1, mobile = false, userAgent = null }) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
      screenWidth: width,
      screenHeight: height,
    });
    if (userAgent) {
      await this.send('Emulation.setUserAgentOverride', { userAgent });
    }
    if (mobile) {
      await this.send('Emulation.setUserAgentOverride', {
        userAgent: userAgent || 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      });
    }
    this.viewport = { width, height, mobile, deviceScaleFactor };
  }

  async setTouch(enabled) {
    try {
      await this.send('Emulation.setTouchEmulationEnabled', { enabled, maxTouchPoints: enabled ? 5 : 1 });
    } catch {
      /* older Chrome */
    }
  }

  async waitEvent(method, { from = 0, timeout = 8000, predicate = null } = {}) {
    const find = () => this.events.slice(from).find((event) => event.method === method && (!predicate || predicate(event.params)));
    const immediate = find();
    if (immediate) return immediate;
    return new Promise((resolve, reject) => {
      let settled = false;
      const check = () => {
        if (settled) return;
        const found = find();
        if (!found) return;
        settled = true;
        clearTimeout(timer);
        this.waiters.delete(check);
        resolve(found);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.waiters.delete(check);
        reject(new Error(`Timed out waiting for ${method}`));
      }, timeout);
      this.waiters.add(check);
      check();
    });
  }

  async evaluate(expression, { awaitPromise = true } = {}) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
      throw new Error(`Evaluation failed: ${description}`);
    }
    return result.result?.value;
  }

  async waitForFunction(expression, { timeout = 8000, interval = 60, label = null } = {}) {
    const started = Date.now();
    let lastError = null;
    while (Date.now() - started < timeout) {
      try {
        if (await this.evaluate(`Boolean(${expression})`)) return true;
      } catch (error) {
        lastError = error;
      }
      await sleep(interval);
    }
    throw new Error(`waitForFunction timed out${label ? ` (${label})` : ''}: ${expression}${lastError ? `; last error: ${lastError.message}` : ''}`);
  }

  async goto(url, { waitForApp = true } = {}) {
    const from = this.events.length;
    await this.send('Page.navigate', { url });
    await this.waitEvent('Page.loadEventFired', { from, timeout: 12000 });
    await this.waitForFunction("document.readyState === 'complete'");
    if (waitForApp) {
      await this.waitForFunction("!!document.querySelector('.home, .room')", { label: 'app rendered' });
    }
    await sleep(180);
  }

  async reload({ waitForApp = true } = {}) {
    const from = this.events.length;
    await this.send('Page.reload', {});
    await this.waitEvent('Page.loadEventFired', { from, timeout: 12000 });
    await this.waitForFunction("document.readyState === 'complete'");
    if (waitForApp) {
      await this.waitForFunction("!!document.querySelector('.home, .room')", { label: 'app rendered after reload' });
    }
    await sleep(180);
  }

  async click(selector) {
    const result = await this.evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return false;
      element.click();
      return true;
    })()`);
    if (!result) throw new Error(`Element not found for click: ${selector}`);
    await sleep(90);
  }

  async fill(selector, value) {
    const result = await this.evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return false;
      element.focus();
      element.value = ${JSON.stringify(value)};
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!result) throw new Error(`Element not found for fill: ${selector}`);
    await sleep(50);
  }

  async setFileInputFiles(selector, files) {
    const evaluation = await this.send('Runtime.evaluate', {
      expression: `document.querySelector(${JSON.stringify(selector)})`,
    });
    const objectId = evaluation.result?.objectId;
    if (!objectId) throw new Error(`File input not found: ${selector}`);
    await this.send('DOM.setFileInputFiles', { files, objectId });
    await sleep(350);
  }

  async text(selector) {
    return this.evaluate(`document.querySelector(${JSON.stringify(selector)})?.innerText || ''`);
  }

  async screenshot(filePath, { fullPage = false } = {}) {
    mkdirSync(dirname(filePath), { recursive: true });
    let clip = undefined;
    if (fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const content = metrics.cssContentSize || metrics.contentSize;
      clip = { x: 0, y: 0, width: Math.ceil(content.width), height: Math.ceil(content.height), scale: 1 };
    }
    const shot = await this.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: fullPage,
      ...(clip ? { clip } : {}),
    });
    writeFileSync(filePath, Buffer.from(shot.data, 'base64'));
    return filePath;
  }

  async close() {
    try {
      await this.browser.send('Target.closeTarget', { targetId: this.targetId });
    } catch {
      /* ignore */
    }
    if (this.browserContextId) {
      try {
        await this.browser.send('Target.disposeBrowserContext', { browserContextId: this.browserContextId });
      } catch {
        /* ignore */
      }
    }
  }
}

export { sleep };
