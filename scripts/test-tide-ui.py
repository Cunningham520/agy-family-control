"""Optional UI regression smoke test. Uses only an in-memory loopback hub and synthetic data."""
import json
import re
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
START = """
import { startNodeServer } from './packages/server-node/src/server.mjs';
const server = await startNodeServer({host:'127.0.0.1', publicHost:'127.0.0.1', port:0,
    dbPath:':memory:', allowInsecureHttp:'true', disableBackgroundJobs:true});
console.log(server.port);
"""


def check_art(page, host):
    art = page.locator(host + ' > svg.th-print')
    assert art.count() == 1 and art.is_visible(), host
    assert art.get_attribute('aria-hidden') == 'true'
    assert art.locator('image, foreignObject').count() == 0
    assert art.locator('path').count() > 10
    assert art.evaluate('''svg => [...svg.querySelectorAll('use')].every(node => {
        const href = node.getAttribute('href');
        return href.startsWith('#') && svg.contains(document.getElementById(href.slice(1)));
    })''')
    if host != '.th-surf':
        # Round suns and petals must remain round even in narrow, tall panels.
        assert art.evaluate('''svg => {
            const m = svg.getScreenCTM();
            return m.a > 0 && Math.abs(m.a - m.d) < .001;
        }''')


def check_quota_controls(page):
    assert page.locator('button.th-amount').count() == 4
    assert page.locator('button.th-amount[aria-pressed=true]').count() == 1
    assert page.locator('button.th-read,button.th-amount').evaluate_all('''buttons =>
        buttons.every(b => b.getAttribute('aria-label') && b.tabIndex === 0 && !b.disabled)''')


def run(browser, url):
    for file in ('dist/mcp-app/app.html', 'packages/cf-hub/src/tide/tide.generated.ts',
                 'packages/cf-hub/src/tide/console-style.ts', 'packages/cf-hub/src/tide/dial-style.ts',
                 'sidecars/monitor/composer-hud-client.js', 'sidecars/monitor/main.mjs'):
        assert not re.search(r'data:image/(?:webp|png|jpe?g|avif|gif)', (ROOT/file).read_text('utf8'), re.I), file
    errors, requests = [], []
    page = browser.new_page(reduced_motion='reduce', locale='zh-CN')
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda req: requests.append(req.url))
    page.set_default_timeout(6000)
    page.add_init_script('''window.notes = 0;
      const oscillator = AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator = function() { window.notes++; return oscillator.call(this); };''')
    page.goto(url)
    page.wait_for_selector('.th-read')
    check_art(page, '.th-surf')
    check_quota_controls(page)
    assert page.locator('.qc-chart .qc-bar').count() == 4
    assert page.locator('.qc-chart .qc-reference').count() == 4
    assert page.locator('.qc-chart .qc-gap').count() == 1
    assert page.locator('.qc-gap').get_attribute('width') == '10%'
    assert page.locator('.qc-chart [aria-pressed=true]').get_attribute('data-window') == '3p-5h'
    assert page.locator('#kpi-today-steps').inner_text() == '68% / 10%'
    assert page.locator('#kpi-today-cost').inner_text() == '78%'
    assert '64 个百分点' in page.locator('.qc-insight').inner_text()
    assert page.locator('.qc-share').first.inner_text() == '80%'  # 24 / 30 of this member’s 5h allocation
    assert page.locator('.qc-average').count() == 1
    assert not any(u.endswith('/tide-motion.js') for u in requests)
    assert page.locator('#th-motion').is_disabled()
    assert page.locator('[data-chime]').count() == 0
    page.locator('.th-amount').last.press('Enter')
    assert page.locator('.th-read .th-name').inner_text() == 'Claude / GPT'
    assert '本周' in page.locator('.th-period').inner_text()
    assert page.locator('#kpi-today-cost').inner_text() == '72%'
    assert page.locator('#kpi-today-steps').inner_text() == '— / —'
    assert page.locator('.qc-share').first.inner_text() == '113.3%'  # weekly 34 / 30
    page.locator('.th-read').press('Space')
    assert '5 小时' in page.locator('.th-period').inner_text()
    assert page.locator('#kpi-today-steps').inner_text() == '68% / 10%'
    page.locator('.qc-chart [data-window="gemini-5h"]').press('Enter')
    assert page.locator('#kpi-today-steps').inner_text() == '14% / 0%'
    assert page.locator('.qc-share').first.inner_text() == '20%'  # Gemini 6 / 30
    assert page.evaluate('notes') == 0
    page.locator('#btn-topbar-more').press('Enter')
    page.keyboard.press('Escape')
    assert page.locator('#btn-topbar-more').evaluate('e=>e===document.activeElement')
    page.locator('[data-period="30"]').click()
    assert page.locator('.th-point').count() == 30
    page.locator('.th-point').first.focus()
    assert '较日均' in page.locator('.th-sum').inner_text()
    for target in ('qc-windows','reconciliation-card'):
        page.locator('[data-overview-target="'+target+'"]').click()
        assert page.evaluate('document.activeElement.id') == target
    for item in ('seats','votes'):
        page.locator('[data-overview-target="sec-'+item+'"]').click()
        assert page.locator('#sec-'+item).is_visible()
        page.locator('[data-nav="sec-overview"]').click()
    page.locator('#th-family').click()
    assert page.locator('#family-views').evaluate('e=>e.open')
    assert page.locator('#view-family-id').evaluate('e=>document.activeElement===e')
    page.locator('#family-views summary').click()
    assert page.locator('#family-views').is_hidden()
    assert page.locator('#bucket-gauges [data-pool] .chamber').count() == 4
    assert page.locator('.th-ledger .kpi-row').count() == 4
    for width in (320, 390, 740, 768, 1190, 1440, 2160, 2560):
        page.set_viewport_size({'width': width, 'height': 880})
        # Wait for the viewport media queries and container layout to settle.
        page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), width
        assert page.evaluate('''() => [...document.querySelectorAll('button.qc-line')].every(e => {
            const track = e.querySelector('.qc-bar').getBoundingClientRect();
            const row = e.getBoundingClientRect();
            return track.height >= 18 && track.left >= row.left && track.right <= row.right &&
              track.top >= row.top && track.bottom <= row.bottom && e.scrollWidth <= e.clientWidth+1;
        })'''), width
        assert page.evaluate('''() => {
            const box = sel => document.querySelector(sel).getBoundingClientRect();
            const entries = [...document.querySelectorAll('.th-ledger .kpi-row')].map(e=>e.getBoundingClientRect());
            const ledger = box('.th-ledger'), hero = box('.th-scene');
            const columns = innerWidth > 740 ? 4 : 2;
            return hero.left < 1 && Math.abs(hero.right-document.documentElement.clientWidth)<1 &&
                Math.abs(hero.bottom-ledger.top)<1 && ledger.bottom <= box('.th-paper').top+1 &&
                entries.every((e,i) => e.left >= ledger.left-1 && e.right <= ledger.right+1 &&
                   (i%columns === 0 || (e.left >= entries[i-1].right-1 && e.top === entries[i-1].top))) &&
                [...document.querySelectorAll('.chamber')].every(row=>{
                    const eta = row.querySelector('.chamber__eta'), pace = row.querySelector('.chamber__pace');
                    return !eta || !pace || eta.getBoundingClientRect().top >= pace.getBoundingClientRect().bottom-1;
                });
        }'''), width
        assert page.evaluate('''() => document.querySelector('#drift-banner').getBoundingClientRect().top + scrollY >= document.querySelector('.app-rail').offsetHeight'''), width
    page.set_viewport_size({'width': 390, 'height': 840})
    for section in ('seats', 'chat', 'votes', 'governance', 'owner', 'notify', 'keyring', 'overview'):
        page.locator('[data-nav="sec-'+section+'"]').click()
        assert page.locator('#sec-'+section).is_visible(), section
        if section != 'overview':
            check_art(page, '#th-cover')
        else:
            assert page.locator('#th-cover').is_hidden()
    # Simulate an owner-to-member change against the actual packaged renderer in isolation.
    bundle = (ROOT / 'packages/cf-hub/src/tide/tide.generated.ts').read_text('utf8')
    client = json.loads(bundle.split('export const tideClient = ', 1)[1].strip().rstrip(';'))
    page.route('**/fixture.js', lambda route: route.fulfill(content_type='application/javascript', body=client))
    page.add_script_tag(url='/fixture.js')
    page.evaluate('''() => {
      window.TideConsole.renderOverview({records:new Map([['gemini-5h',{officialRemPpm:900000,windowResetAtMs:1}]]),locale:'zh-CN',name:'<i>test</i>',admin:false,members:[{accountBlindId:'a',lastSeenMs:55}],names:new Map([['a','A']]),last:0,daily:[{dayKey:'2000-01-01',totalTokens:123}]});
    }''')
    assert not page.locator('.qc-share,.qc-member-bar,.qc-reference,.qc-gap').count()
    assert page.locator('#kpi-today-cost').inner_text() == '—'
    assert page.locator('#th-trends').is_hidden()
    assert page.locator('#th-graph').inner_text() == ''
    assert not page.locator('#th-feed time, #th-name i').count()
    page.locator('.th-amount').first.click()
    assert page.locator('.th-number').inner_text() == '—'
    assert '重新采样' in page.locator('.th-reset').inner_text()
    page.close()
    page = browser.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script('''const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(kind, ...a) {
          return kind==='webgl2' ? null : get.call(this,kind,...a);
        };''')
    page.goto(url)
    page.wait_for_selector('.th-read')
    page.wait_for_function('document.getElementById("th-motion").hidden')
    assert page.locator('#th-dust').is_hidden()
    page.locator('.th-amount').last.click()
    assert 'Claude' in page.locator('.th-read').inner_text()
    page.goto((ROOT/'dist/mcp-app/app.html').as_uri())
    page.wait_for_selector('.th-read')
    for width in (320, 390, 580, 640, 920):
        page.set_viewport_size({'width': width, 'height': 840})
        for tab in ('family', 'switch', 'chat', 'privacy', 'quota'):
            page.locator('[data-tab="'+tab+'"]').click()
            check_art(page, '.th-surf' if tab == 'quota' else '.fc-gallery')
            if tab == 'quota':
                check_quota_controls(page)
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width, tab)
    assert page.locator('canvas').count() == 0
    assert not errors, errors
    print('PASS: linked quota comparison, reference lines, shortcuts, vector artwork, ledger layout, responsive panels, keyboard, motion preferences, fallback, member privacy, stale readings')


if __name__ == '__main__':
    with subprocess.Popen(['node', '--input-type=module', '-e', START], cwd=ROOT,
                          stdout=subprocess.PIPE, text=True) as server:
        try:
            port = int(server.stdout.readline())
            with sync_playwright() as p:
                browser = p.chromium.launch()
                run(browser, f'http://127.0.0.1:{port}/?demo=1')
                browser.close()
        finally:
            server.terminate()
