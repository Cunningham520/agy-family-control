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
        page.set_default_timeout(2400)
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
        # The account row must recover independently, without a new identity or quota payload.
        def sidebar(html):
            page.evaluate("""html => {
              const aside = document.querySelector('aside');
              aside.innerHTML = html;
              window.feed();
            }""", html)

        sidebar('<button data-testid="settings-button" disabled>Settings</button>')
        page.wait_for_timeout(200)
        page.locator('aside button[data-testid="settings-button"]').evaluate('el => el.disabled=false')
        check('settings enabled after first render')
        sidebar('<div role="button"><svg></svg></div>')
        page.wait_for_timeout(200)
        page.locator('aside [role="button"]').evaluate("el => el.setAttribute('aria-label','设置')")
        check('late accessible label without test ID')
        sidebar('''<div style="display:flex;flex-direction:column">
          <div class="row" id="footer"><button><span>Settings</span></button><button>Help</button></div>
        </div>''')
        check('relabelled footer with new class names')
        assert page.locator(ACCOUNT+' + #footer').count() == 1
        page.evaluate("""() => {
          const aside = document.querySelector('aside');
          aside.replaceWith(aside.cloneNode(true));
        }""")
        page.wait_for_timeout(200)
        page.locator(ACCOUNT+' button').click()
        assert page.locator('.agyfc-popover').is_visible(), 'cloned trigger lost its listener'
        page.keyboard.press('Escape')
        page.evaluate("""() => {
          document.querySelector('aside').setAttribute('aria-hidden','true')
          document.querySelector('main:not([hidden])').insertAdjacentHTML('beforeend',
            '<button aria-label="Model Settings">Settings</button>')
          document.querySelector('section').insertAdjacentHTML('afterbegin',
            '<button data-testid="settings-button">Settings</button>')
        }""")
        page.wait_for_timeout(220)
        assert page.locator(ACCOUNT).count() == 0, 'never mount in composer, dialog or hidden sidebar'
        page.evaluate("document.querySelector('aside').removeAttribute('aria-hidden')")
        check('reveal with unrelated settings controls')
        assert page.locator('aside '+ACCOUNT).count() == 1
        page.evaluate("""() => {
          window.__agyFcHud.update({settings:{sidebarAccountSwitcherEnabled:false}})
          window.dispatchEvent(new Event('resize'))
        }""")
        page.wait_for_timeout(220)
        assert page.locator(ACCOUNT).count() == 0 and page.locator(BAR).count() == 1
        sidebar('<button data-testid="settings-button">Settings</button>')
        check('opt-in restores exactly one account row')
        # Keep one card open across tool-only writes and completed generations.
        page.evaluate('''() => {
          document.querySelector('section[role=dialog]').remove();
          const id='11111111-1111-4111-8111-111111111111';
          const card=document.querySelector('main:not([hidden])');
          card.setAttribute('data-conversation-id',id);
          window.report=(steps,generations,tokens,speed) => window.__agyFcHud.update({
            locale:'zh-CN',settings:{composerLocalStatsEnabled:true},
            localTelemetry:{byConversation:{[id]:{turnsCount:1,stepsCount:steps,updatedAtMs:10000+steps*1000,
              generationCount:generations,cumulativeTokens:tokens,latestSpeedTps:speed}}}
          });
          report(180,50,14700000,101.1);
        }''')
        page.locator(BAR+' .agyfc-speed-btn').click()
        pop = page.locator('.agyfc-popover')
        assert not errors, errors
        assert '1 / 180' in pop.inner_text() and '本机读取' in pop.inner_text()
        status = page.evaluate('report(188,50,14700000,101.1)')
        assert status['watching'] and not status['running'] and len(status['ids']) == 1
        assert '1 / 188' in pop.inner_text() and '14.7M' in pop.inner_text()
        page.evaluate('''() => {
          const stop=document.createElement('button');stop.setAttribute('aria-label','Stop');
          document.querySelector('main:not([hidden])').appendChild(stop);
          report(189,50,14700000,101.1);
        }''')
        assert '1 / 189' in pop.inner_text() and '14.7M' in pop.inner_text()
        page.evaluate('report(192,54,16616092,131.8)')
        assert '1 / 192' in pop.inner_text() and '16.6M' in pop.inner_text() and '131.8' in pop.inner_text()
        assert '131.8' in page.locator('.agyfc-speed-val').inner_text()
        page.evaluate('''() => {
          const id = document.querySelector('main:not([hidden])').getAttribute('data-conversation-id');
          const agent = {scopeKey:'two',actualModel:'child',stepsCount:8,turnsCount:0,toolTimeMs:3500,
            cumulativeTokens:1500,generationCount:1,latestSpeedTps:47.2,costMicroUsd:30000,latestTtftMs:1250,
            firstTokenLatencyMs:2100,recentSeries:[{tps:47.2,cacheHitPct:50,streaming:true}],recentAvgSpeedTps:21};
          window.agents=(more)=>window.__agyFcHud.update({localTelemetry:{byConversation:{[id]:{
            actualModel:'main',turnsCount:2,stepsCount:310,cumulativeTokens:5000,costMicroUsd:50000,
            generationCount:12,agentStats:{available:true,linked:more?2:1,missing:0,
              agents:more?[{...agent,scopeKey:'one',actualModel:'sibling'},agent]:[agent]}}}}});
          agents(false);
        }''')
        assert '2 / 310' in pop.inner_text() and '$0.08' in pop.inner_text()
        page.locator('.agyfc-scope').select_option(value='two')
        assert '0 / 8' in pop.inner_text() and '3.5秒' in pop.inner_text() and '21.0 tok/s' in pop.inner_text()
        assert '首次生成 TTFT' in pop.inner_text() and '2.1秒' in pop.inner_text()
        page.evaluate('agents(true)')
        assert page.locator('.agyfc-scope').input_value() == 'two' and '$0.11' in pop.inner_text()
        page.locator('.agyfc-scope').select_option(value='')
        assert '2 / 310' in pop.inner_text() and '0 / 8' not in pop.inner_text()
        print('subagent selection, stable scope, combined price, separate TTFT and recent average passed',flush=True)
        page.evaluate('report(3,0,0,null)')
        assert '1 / 3' in pop.inner_text() and '等待输出' in pop.inner_text() and '131.8' not in pop.inner_text()
        status = page.evaluate('window.__agyFcHud.update({settings:{composerLocalStatsEnabled:false}})')
        assert status['ids'] == [] and not status['watching'] and not pop.count()
        print('open stats: steps, waiting for output, token/speed update and opt-out passed',flush=True)
        page.evaluate("""() => {
          window.profiles = {activeProfileKey:'a'.repeat(16), profiles:['a','b'].map(name => ({
            profileKey:name.repeat(16), displayName:name, hasCredential:true, isFamilyAccount:false,
            mode:'personal_bypass'
          }))};
          window.__agyFcHud.update({accountProfiles:profiles});
        }""")
        page.locator(ACCOUNT+' button').first.click()
        assert page.locator('.agyfc-popover').is_visible()
        inactive = page.locator('.agyfc-acct-card:not(.is-active)')
        assert '缓存 · 个人独享' in inactive.inner_text()
        assert '缓存 · 个人独享' not in page.locator('.agyfc-acct-card.is-active').inner_text()
        inactive.click()
        assert '登录后会重新核对' in page.locator('[data-agyfc-root=action-modal]').inner_text()
        confirm = page.locator('[data-agyfc-root=action-modal] .agyfc-btn-primary')
        assert confirm.inner_text() == '确认切换'
        confirm.focus()
        assert confirm.evaluate("""button => {
          for (let i=0;i<12;i++) window.__agyFcHud.update({accountProfiles:{
            ...profiles, profiles:profiles.profiles.map(p=>({...p,syncedAtMs:Date.now()+i}))
          }});
          return button.isConnected && document.activeElement === button;
        }""")
        page.evaluate("""() => {
          profiles.profiles[1].needsRelogin = true;
          window.__agyFcHud.update({accountProfiles:profiles});
        }""")
        assert confirm.inner_text() != '确认切换'
        page.keyboard.press('Escape')
        print('switch dialog: stable confirmation during 12 updates, invalidated after eligibility change',flush=True)
        page.evaluate('window.__agyFcHud.destroy(); window.dispatchEvent(new Event("focus"))')
        page.wait_for_timeout(520)
        check('teardown', 0)
        browser.close()


if __name__ == '__main__':
    run()
