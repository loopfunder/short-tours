"""Headless tests of the nested Pages layout. Every browser request is intercepted."""
import argparse
import copy
import json
import mimetypes
import re
import unittest
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SITE = 'http://short-tours.test/projects/short-tours/'
PREFIX = urlsplit(SITE).path
INDEX = json.loads((ROOT / 'tours/index.json').read_text())
PAGES = json.loads((ROOT / 'test/fixtures/atlas-activity.json').read_text())
HISTORY = json.loads((ROOT / 'test/fixtures/atlas-timeline.json').read_text())
BROWSER = None

PRESENCE = """
export function join(project, opts) {
  window.testPresence = {project, moves:[], left:false, emit:opts.onChange};
  opts.onChange({enabled:true, count:3, selfKey:'me', visitors:[
    {key:'me', slot:'s007', x:0, y:0},
    {key:'other', slot:'s007', x:-30, y:10, handle:'~lee'},
    {key:'bad', slot:'s007', x:NaN, y:2, handle:'ignored'}]});
  return {active:true};
}
export function move(point) { window.testPresence.moves.push(point); }
export function leave() { window.testPresence.left = true; }
"""


class AtlasTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner = sync_playwright().start()
        cls.addClassCleanup(runner.stop)
        browser = runner.chromium.launch(executable_path=BROWSER, headless=True,
                                         args=['--single-process', '--disable-gpu'])
        cls.addClassCleanup(browser.close)
        cls.context = browser.new_context(reduced_motion='reduce')

    def atlas(self, width, suffix='', clock=False, motion='reduce', initial=None):
        page = self.context.new_page()
        self.addCleanup(page.close)
        page.set_viewport_size({'width': width, 'height': 900})
        page.emulate_media(reduced_motion=motion)
        state = dict(index=copy.deepcopy(INDEX), activity=None, timeline=HISTORY,
                     queries=[], local_reads=0, presence=0, errors=[], forbidden=[])
        state.update(initial or {})
        page.on('pageerror', lambda error: state['errors'].append(str(error)))
        if clock:
            page.clock.install()
        def serve(route):
            url = urlsplit(route.request.url)
            if route.request.method != 'GET':
                state['forbidden'].append(route.request.method)
                return route.abort()
            if url.netloc == 'loopfunder.com':
                if url.path == '/js/world-presence.js':
                    state['presence'] += 1
                    return route.fulfill(body=PRESENCE, content_type='application/javascript')
                query = parse_qs(url.query)
                action = query.get('action', [''])[0]
                if url.path == '/api/desk' and action in ('activity', 'timeline') and query['project'] == ['short-tours']:
                    state['queries'].append(query)
                    return route.fulfill(json=state[action]) if state[action] is not None else route.abort()
            if url.netloc == 'short-tours.test' and url.path.startswith(PREFIX):
                path = url.path.removeprefix(PREFIX) or 'index.html'
                if path == 'tours/index.json':
                    state['local_reads'] += 1
                    return route.fulfill(json=state['index'])
                if re.fullmatch(r'index\.html|(?:src|thumbs)/[\w.-]+|test/gallery-(?:navigation|controls)\.html', path):
                    file = ROOT / path
                    if file.is_file():
                        return route.fulfill(body=file.read_bytes(), content_type=mimetypes.guess_type(path)[0])
                if path == 'favicon.ico':
                    return route.fulfill(status=204)
            state['forbidden'].append(url.path)
            route.abort()
        page.route('**/*', serve)
        self.addCleanup(lambda: self.assertEqual(state['errors'] + state['forbidden'], []))
        page.goto(SITE + suffix)
        return page, state

    def test_open_plate_links_to_its_exact_board_card(self):
        for width in (375, 1440):
            with self.subTest(width=width):
                page, state = self.atlas(width)
                slot = INDEX['slots'][0]
                plate = page.locator('#slot-grid > li').first
                expect(plate).to_contain_text(slot['title'])
                link = plate.get_by_role('link', name='Claim this spot', exact=True)
                expect(link).to_have_attribute('href', 'https://loopfunder.com/help-build/short-tours?claim=' + slot['id'])
                plate.locator('summary').focus()
                page.keyboard.press('Enter')
                expect(plate.locator('.slot-info')).to_be_visible()
                expect(plate).to_contain_text('How it works')
                for item in INDEX['slots']:
                    card = page.locator('#' + item['id'])
                    brief = item['detail']
                    expect(card.locator('summary')).to_contain_text(brief['tier'])
                    expect(card.locator('summary')).to_contain_text(str(brief['effort']['minutes']) + ' min')
                    expect(card.locator('img')).to_have_attribute('src', brief['preview'])
                    expect(card.locator('a')).to_have_attribute('href', re.compile(r'\?claim=' + item['id'] + '$'))
                self.assertEqual(state['presence'], 0)
                self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))

    def test_live_arrival_release_removal_and_fallback(self):
        for width in (375, 1440):
            page, state = self.atlas(width, '#s007', clock=True)
            expect(page.locator('#s007 details')).to_have_attribute('open', '')
            # Advance polling explicitly through the visibility lifecycle without waiting in real time.
            def refresh(activity):
                state['activity'] = activity
                page.evaluate("""() => {
                  for (const hidden of [true, false]) {
                    Object.defineProperty(document,'hidden',{value:hidden,configurable:true});
                    document.dispatchEvent(new Event('visibilitychange'));
                  }
                }""")
            plate = page.locator('#s007')
            for i, name in [(0, 'Claimed by ~ada'), (1, 'Being checked')]:
                refresh(PAGES[i])
                expect(plate.locator('summary')).to_contain_text(name)
                expect(plate.locator('a')).to_have_count(0)
                expect(page.locator('#activity-list')).to_contain_text(name)
            for name in ['checked','agreeing']:
                phase = copy.deepcopy(PAGES[1])
                phase['live'][0]['state'] = name
                refresh(phase)
                expect(plate).to_have_attribute('data-state', name)
                self.assertEqual(plate.locator('summary').evaluate('e=>getComputedStyle(e).animationName'), 'none')
            refresh(PAGES[2])
            expect(plate).to_contain_text('awaiting drawing')
            art = dict(INDEX['tours'][0], id='s007', title='Arriving drawing', author='~ada')
            state['index']['tours'].append(art)
            state['index']['slots'] = [s for s in INDEX['slots'] if s['id'] != 's007']
            refresh(PAGES[2])
            built = page.locator('#tour-grid [data-plate=s007]')
            expect(built).to_contain_text('Placed by ~ada')
            expect(plate).to_have_count(0)
            built.locator('a').click()
            expect(page.locator('#tour-title')).to_have_text('Arriving drawing')
            refresh(PAGES[3])
            expect(built).to_have_count(0)
            expect(plate).to_have_attribute('data-state', 'open')
            state['index'] = copy.deepcopy(INDEX)
            refresh(PAGES[4])
            expect(plate).to_contain_text('Claimed by ~lee')
            refresh(PAGES[5])
            expect(plate).to_have_attribute('data-state', 'open')
            self.assertTrue(any(q.get('since') == ['c5'] for q in state['queries']))
            refresh(None)
            # The desk is down. Only the local index advances.
            state['index']['tours'].append(art)
            state['index']['slots'] = [s for s in INDEX['slots'] if s['id'] != 's007']
            page.clock.fast_forward(16000)
            expect(built).to_contain_text('Placed by ~ada')
            expect(page.locator('#activity-list')).to_contain_text('Arriving drawing')
            self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))

    def test_replay_and_return(self):
        for width in (375, 1440):
            page, state = self.atlas(width, '?replay=1#s004')
            scrub = page.locator('#scrub')
            expect(page.locator('#player')).to_have_attribute('data-ready','true')
            expect(page.locator('#tour-grid > li')).to_have_count(0)
            expect(page.locator('#featured')).to_be_hidden()
            scrub.focus()
            for i in range(4):
                page.keyboard.press('ArrowRight')
            expect(page.locator('#tour-grid .historical')).to_contain_text('S004')
            page.keyboard.press('ArrowRight')
            expect(page.locator('#tour-grid .historical')).to_have_count(0)
            page.keyboard.press('ArrowRight')
            expect(page.locator('#tour-title')).to_have_text(next(t['title'] for t in INDEX['tours'] if t['id']=='s004'))
            for speed in ['1','4','16']:
                page.select_option('#speed',speed)
            page.click('#play')
            expect(page.locator('#play')).to_have_text('Play again')
            ids = lambda: page.locator('#tour-grid > li').evaluate_all('rows=>rows.map(r=>r.dataset.plate)')
            end = ids()
            self.assertEqual(set(end), {t['id'] for t in INDEX['tours']})
            expect(page.locator('#frame-label')).to_contain_text(str(len(INDEX['tours']))+' plates')
            expect(page.locator('#frame-label')).to_contain_text('UTC')
            page.click('#back-live')
            expect(page.locator('#replay')).to_be_focused()
            self.assertNotIn('replay=', page.url)
            self.assertEqual(ids(), end)
            expect(page.locator('#tour-title')).to_have_text(next(t['title'] for t in INDEX['tours'] if t['id']=='s004'))
            page.click('#replay')
            expect(scrub).to_have_value('0')
            self.assertEqual(len([q for q in state['queries'] if q['action']==['timeline']]),1)
            self.assertTrue(page.evaluate('document.documentElement.scrollWidth <= innerWidth'))

    def test_presence_and_existing_gallery_interactions(self):
        for width in (375, 1440):
            page, state = self.atlas(width)
            expect(page.locator('#s007')).to_be_visible()
            page.locator('#people').check()
            expect(page.locator('#people-count')).to_have_text('3 people here')
            dot = page.locator('#s007 .visitor-dot')
            expect(dot).to_have_count(1)
            expect(dot).to_have_attribute('title','~lee')
            self.assertEqual(dot.evaluate("e=>[e.style.left,e.style.top]"), ['0%','99.99%'])
            page.locator('#s007 summary').focus()
            page.wait_for_function("window.testPresence.moves.some(p=>p.slot==='s007' && p.x===.5 && p.y===2.5)")
            page.locator('#people').uncheck()
            expect(dot).to_have_count(0)
            self.assertTrue(page.evaluate('testPresence.left'))
            page.evaluate("testPresence.emit({enabled:true,count:99,visitors:[]})")
            expect(page.locator('#people-count')).to_be_empty()
            page.locator('#people').check()
            expect(page.locator('#people-count')).to_have_text('3 people here')
            page.evaluate("""testPresence.emit({enabled:true,count:80,visitors:Array.from({length:80},(_,i)=>({
                  key:String(i),x:0.5,y:2.5,handle:'<img src=x>'
                }))})""")
            expect(page.locator('#s007 .visitor-dot')).to_have_count(50)
            expect(page.locator('#s007 .visitor-dot').first).to_have_attribute('title','a visitor')
            for harness in ['gallery-navigation','gallery-controls']:
                page.goto(SITE+'test/'+harness+'.html')
                expect(page.locator('#result')).to_have_text('PASS')
            self.assertGreaterEqual(state['presence'],1)


    def test_poll_backoff_visibility_and_offline_replay(self):
        page, state = self.atlas(375, clock=True, initial={'timeline':None, 'activity':PAGES[0]})
        marker = page.locator('#s007')
        expect(marker).to_have_attribute('data-state','claimed')
        # A repeated snapshot retains its focused disclosure and the live region stays quiet.
        marker.locator('summary').focus()
        page.evaluate("""window.spoken = [];
          new MutationObserver(()=>spoken.push(1)).observe(document.querySelector('#changes'),{childList:true})""")
        page.clock.fast_forward(15100)
        expect(marker.locator('summary')).to_be_focused()
        self.assertEqual(page.evaluate('spoken.length'),0)
        state['activity'] = None
        page.clock.fast_forward(15100)
        expect(marker).to_have_attribute('data-state','open')
        count = len(state['queries'])
        baseline = state['local_reads']
        page.clock.fast_forward(15100)
        page.wait_for_timeout(50)
        self.assertGreater(state['local_reads'],baseline)
        self.assertEqual(len(state['queries']),count)
        def hidden(flag):
            page.evaluate("""flag=>{
              Object.defineProperty(document,'hidden',{configurable:true,value:flag});
              document.dispatchEvent(new Event('visibilitychange'));
            }""",flag)
        hidden(True)
        baseline = (len(state['queries']),state['local_reads'])
        page.clock.fast_forward(120000)
        self.assertEqual((len(state['queries']),state['local_reads']),baseline)
        hidden(False)
        page.click('#replay')
        expect(page.locator('#player')).to_have_attribute('data-ready','true')
        expect(page.locator('#frame-label')).to_contain_text('Published order')
        page.locator('#scrub').focus()
        page.keyboard.press('End')
        expect(page.locator('#tour-grid > li')).to_have_count(len(INDEX['tours']))
        page.go_back()
        expect(page.locator('#happening')).to_be_visible()

    def test_motion_and_pause(self):
        page, state = self.atlas(1440, clock=True, motion='no-preference', initial={'activity':PAGES[1]})
        expect(page.locator('#s007')).to_have_attribute('data-state','submitted')
        self.assertEqual(page.locator('#s007 summary').evaluate('e=>getComputedStyle(e).animationName'), 'checking')
        page.click('#replay')
        expect(page.locator('#play')).to_have_text('Pause')
        page.click('#play')
        expect(page.locator('#play')).to_have_text('Play')
        before = page.locator('#scrub').input_value()
        page.clock.fast_forward(1800)
        self.assertEqual(page.locator('#scrub').input_value(),before)
        page.click('#play')
        page.emulate_media(reduced_motion='reduce')
        expect(page.locator('#play')).to_have_text('Play')
        page.click('#back-live')
        expect(page.locator('#people')).not_to_be_checked()
        self.assertEqual(page.locator('#s007 summary').evaluate('e=>getComputedStyle(e).animationName'), 'none')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', help='Path to an installed Chromium headless shell')
    options, remaining = parser.parse_known_args()
    BROWSER = options.browser
    unittest.main(argv=[__file__, *remaining])
