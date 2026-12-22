import assert from 'node:assert/strict'
import { expect } from 'e2e'
import { Given, Then, When } from './fixtures.js'

async function evaluate(browser: any, script: string) {
  return browser.evaluate(script)
}

async function waitFor(browser: any, predicate: string, _description: string) {
  await expect.poll(async () => evaluate(browser, '(' + predicate + ')()')).toBe(true)
}

async function waitSelector(browser: any, selector: string) {
  await waitFor(browser, '() => Boolean(document.querySelector(' + JSON.stringify(selector) + '))', selector)
}

async function clickSelector(browser: any, selector: string) {
  await evaluate(browser, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error('missing element: ' + ${JSON.stringify(selector)});
    element.click();
  })()`)
}

async function setField(browser: any, selector: string, value: string, kind: string = 'input') {
  const prototype = kind === 'textarea' ? 'HTMLTextAreaElement' : kind === 'select' ? 'HTMLSelectElement' : 'HTMLInputElement'
  await evaluate(browser, `(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) throw new Error('missing field: ' + ${JSON.stringify(selector)});
    const setter = Object.getOwnPropertyDescriptor(${prototype}.prototype, 'value').set;
    setter.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  })()`)
}

async function openWorklog(browser: any) {
  await evaluate(browser, `(() => {
    const icon = document.querySelector('[data-worklog-icon]');
    if (!icon) throw new Error('Worklog sidebar icon is missing');
    const button = icon.closest('button');
    if (!button) throw new Error('Worklog sidebar button is missing');
    button.click();
  })()`)
  await waitSelector(browser, '[data-wl-page]')
  await waitSelector(browser, '[data-wl-quadrant="q1"]')
}

async function dismissWorklogOverlays(browser: any) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const clicked = await browser.evaluate(`(() => {
      const labels = ['Continue', '继续', 'Close', '关闭', '知道了', '开始使用'];
      const dialogs = [...document.querySelectorAll('[role="dialog"]')];
      for (const dialog of dialogs) {
        const style = getComputedStyle(dialog);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const buttons = [...dialog.querySelectorAll('button')];
        const target = buttons.find(button => {
          const text = (button.textContent || '').trim();
          const aria = button.getAttribute('aria-label') || '';
          return labels.includes(text) || labels.includes(aria);
        });
        if (target) {
          target.click();
          return true;
        }
      }
      return false;
    })()`)
    if (clicked !== true) return
    await new Promise(resolve => setTimeout(resolve, 400))
  }
}

Given('the authenticated Web GUI is open for Worklog', async ({ e2e }) => {
  const token = process.env.DSH_TEST_TOKEN
  if (!token) throw new Error('DSH_TEST_TOKEN is required')
  await e2e.fixtures.app.open('/?token=' + encodeURIComponent(token))
  await dismissWorklogOverlays(e2e.fixtures.browser)
})

async function clickTaskAction(browser: any, title: string, selector: string) {
  await evaluate(browser, `(() => {
    const rows = [...document.querySelectorAll('[data-wl-task-id]')];
    const row = rows.find(item => {
      const label = item.querySelector('.wl-task-title');
      return label !== null && (label.textContent || '').trim() === ${JSON.stringify(title)};
    });
    if (!row) throw new Error('missing Worklog todo: ' + ${JSON.stringify(title)});
    const button = row.querySelector(${JSON.stringify(selector)});
    if (!button) throw new Error('missing action ' + ${JSON.stringify(selector)} + ' for ' + ${JSON.stringify(title)});
    button.click();
  })()`)
}

When('I open the Worklog panel', async ({ e2e }) => {
  await openWorklog(e2e.fixtures.browser)
})

When('I send {string} to the agent in the current session', async ({ e2e }, message: string) => {
  await e2e.fixtures.browser.evaluate(`(async () => {
    const stored = JSON.parse(localStorage.getItem('dsh.sessions.current') || '{}');
    const sessionId = stored.sessionId;
    if (!sessionId) throw new Error('no current session');
    const response = await fetch('/api/session/prompt', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'client-request',
        rpcId: 'bdd-followup-prompt',
        method: 'session/prompt',
        payload: {
          args: {
            request: {
              requestId: 'bdd-worklog-tool-prompt',
              sessionId,
              mode: 'queue',
              content: [{ type: 'text', text: ${JSON.stringify(message)} }],
            },
          },
        },
      }),
    });
    const prompted = await response.json();
    if (!prompted.result?.ok) throw new Error('session/prompt failed: ' + JSON.stringify(prompted.result));
  })()`)
})

Then('the Worklog page shows all four quadrants', async ({ e2e }) => {
  await waitFor(e2e.fixtures.browser, `() => ['q1', 'q2', 'q3', 'q4'].every(quadrant => document.querySelector('[data-wl-quadrant="' + quadrant + '"]') !== null)`, 'four quadrants')
})

Then('the Worklog page has no reports tab', async ({ e2e }) => {
  await waitFor(e2e.fixtures.browser, `() => document.querySelector('[data-wl-tab="reports"]') === null`, 'no reports tab')
})

When('I add a Worklog todo {string} in quadrant {string}', async ({ e2e }, title: string, quadrant: string) => {
  const browser = e2e.fixtures.browser
  const card = '[data-wl-quadrant="' + quadrant + '"]'
  await clickSelector(browser, card + ' [data-wl-add-task]')
  await waitSelector(browser, card + ' [data-wl-task-title]')
  await setField(browser, card + ' [data-wl-task-title]', title)
  await clickSelector(browser, card + ' [data-wl-save-task]')
  await waitFor(browser, `() => [...document.querySelectorAll('${card} [data-wl-task-id]')].some(row => (row.querySelector('.wl-task-title')?.textContent || '').trim() === ${JSON.stringify(title)})`, 'new Worklog todo')
})

When('I complete the Worklog todo {string}', async ({ e2e }, title: string) => {
  const browser = e2e.fixtures.browser
  await clickTaskAction(browser, title, '[data-wl-complete]')
  await waitFor(browser, `() => ![...document.querySelectorAll('[data-wl-task-id]')].some(row => (row.querySelector('.wl-task-title')?.textContent || '').trim() === ${JSON.stringify(title)})`, 'completed todo removed from quadrants')
})

When('I open the Worklog completed tab', async ({ e2e }) => {
  await clickSelector(e2e.fixtures.browser, '[data-wl-tab="completed"]')
  await waitSelector(e2e.fixtures.browser, '[data-wl-completed-id]')
})

Then('the Worklog completed list contains {string}', async ({ e2e }, title: string) => {
  await waitFor(e2e.fixtures.browser, `() => [...document.querySelectorAll('[data-wl-completed-id] .wl-item-title')].some(item => (item.textContent || '').trim() === ${JSON.stringify(title)})`, 'completed item ' + title)
})

Then('the Worklog quadrant {string} contains {string}', async ({ e2e }, quadrant: string, title: string) => {
  const browser = e2e.fixtures.browser
  const card = '[data-wl-quadrant="' + quadrant + '"]'
  const deadline = Date.now() + 30000
  let found = false
  while (Date.now() < deadline) {
    found = await browser.evaluate(`(() => {
      const card = document.querySelector(${JSON.stringify(card)});
      if (!card) return false;
      return [...card.querySelectorAll('[data-wl-task-id]')].some(row => (row.querySelector('.wl-task-title')?.textContent || '').trim() === ${JSON.stringify(title)});
    })()`)
    if (found) break
    const clicked = await browser.evaluate(`(() => {
      const button = document.querySelector('[data-wl-refresh]');
      if (!button) return false;
      button.click();
      return true;
    })()`)
    if (clicked !== true) break
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  assert.equal(found, true, 'expected Worklog task ' + title + ' in quadrant ' + quadrant)
})
