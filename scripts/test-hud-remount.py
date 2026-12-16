"""Offline HUD regression. Run with Python Playwright and its Chromium browser."""
from pathlib import Path
from playwright.sync_api import sync_playwright

CLIENT = Path(__file__).resolve().parents[1] / 'sidecars/monitor/composer-hud-client.js'
HOST = '''<style>.row { display:flex } .away { display:none }</style>
<aside><button data-testid="settings-button">Settings</button></aside>
<main class="surface-composer-card" data-conversation-id="thread-1">
  <div class="row"><button data-testid="model-selector-trigger">Gemini</button></div>
</main><section role="dialog"><button data-testid="model-selector-trigger">Other</button></section>'''
BAR = '[data-agyfc-root="hud-bar"]'
ACCOUNT = '[data-agyfc-root="acct-trigger-wrap"]'


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True)
        page = browser.new_page(viewport={'width': 1200, 'height': 760})
        page.route('**/*', lambda route: route.abort())
        errors = []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.set_content(HOST)
        page.add_script_tag(content=CLIENT.read_text(encoding='utf-8'))
        page.evaluate('''() => {
          window.feed = () => window.__agyFcHud.update({
            summary: {mode: 'personal_bypass', personalBypass: true, buckets: []},
            settings: {composerHudEnabled: true, sidebarAccountSwitcherEnabled: true},
            localTelemetry: {byConversation: Object.fromEntries([1,2].map(i => ['thread-'+i, {
              latestSpeedTps: 10*i, contextWindow: {usedPct: 30*i, maxTokens: 100000, usedTokens: 30000*i}
            }]))}
          });
          window.feed();
        }''')

        def check(label, expected=1, timeout=750):
            page.wait_for_function('''([a,b,n]) => [a,b].every(s => {
              const nodes = [...document.querySelectorAll(s)];
              return nodes.length === n && nodes.every(el => el.getClientRects().length > 0);
            })''', arg=[BAR, ACCOUNT, expected], timeout=timeout)
            assert not page.locator('section '+BAR).count()
            assert not errors, errors
            print(label, 'bar + switcher per window', expected, flush=True)

        check('initial')
        # One snapshot lands while the workspace is hidden. No state writes after reveal.
        page.evaluate("document.body.className='away'; feed()")
        page.wait_for_timeout(490)
        page.evaluate("document.body.className=''")
        check('CSS-only reveal after hidden snapshot')
        page.evaluate("document.body.className='away'; feed(); document.body.className=''")
        page.set_viewport_size({'width': 780, 'height': 540})
        check('resize after transient zero layout')
        page.evaluate("document.querySelector('main').setAttribute('data-conversation-id','thread-2')")
        page.wait_for_function("document.querySelector('.agyfc-speed-val')?.textContent.includes('20')", timeout=750)
        print('same composer, new conversation, current speed only', flush=True)
        page.evaluate('''() => {
          const main=document.querySelector('main'), aside=document.querySelector('aside');
          main.querySelector('[data-agyfc-root]').remove(); aside.querySelector('[data-agyfc-root]').remove();
          main.replaceWith(main.cloneNode(true)); aside.replaceWith(aside.cloneNode(true));
        }''')
        check('host rebuild without new payload')
        page.evaluate('''() => {
          const old=document.querySelector('main'); const next=old.cloneNode(true);
          old.hidden=true; next.querySelector('[data-agyfc-root]').remove();
          next.querySelector('button').setAttribute('data-testid','model-picker');
          old.after(next);
        }''')
        check('hidden old composer and visible fallback selector')
        for width in [900, 1350, 820, 1250, 840, 1200]:
            page.set_viewport_size({'width': width, 'height': 620})
        page.wait_for_timeout(500)
        check('rapid resizes')
        page.locator(ACCOUNT+' button').first.click()
        assert page.locator('.agyfc-popover').is_visible()
        page.evaluate('window.__agyFcHud.destroy(); window.dispatchEvent(new Event("focus"))')
        page.wait_for_timeout(520)
        check('teardown', 0)
        browser.close()


if __name__ == '__main__':
    run()
