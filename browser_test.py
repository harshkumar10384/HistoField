"""Optional integration test. First run node build.mjs --bundle.
Requires Python Playwright with Chromium installed. CHROME_BIN overrides the browser path.
No camera permission or network access required.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent
errors, requests = [], []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or None)
    page = browser.new_page(viewport={'width': 384, 'height': 844}, offline=True)
    page.set_default_timeout(20000)
    page.on('dialog', lambda dialog: dialog.accept())
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.on('request', lambda req: requests.append(req.url) if req.url.startswith('http') else None)
    page.goto((root / 'HistoField-0.6.0.html').as_uri())
    wait = page.wait_for_selector
    click = page.click
    get = page.locator

    def ready():
        wait('#runScan:visible:enabled')

    def start():
        ready()
        click('#runScan')
        wait('#scReview:visible')
        assert get('#coverage').inner_text() == '100%'

    def fits():
        for w in (320, 384, 768, 1280):
            page.set_viewport_size({'width': w, 'height': 844})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), w
        page.set_viewport_size({'width': 384, 'height': 844})

    def report():
        with page.expect_download() as event:
            click('#scExport')
        dl = event.value
        assert dl.suggested_filename == 'histofield-scan.json'
        s = Path(dl.path()).read_text()
        for hidden in ('data:image', 'blob:', 'base64', '.jpg', 'filename', 'EXIF', 'signature'):
            assert hidden not in s
        return json.loads(s)

    ready()
    fits()
    click('#cellExamples button:nth-child(2)')
    reveal = get('#practiceAnswer').inner_text()
    assert 'Neutrophil' in reveal and 'Monocyte' in reveal
    page.evaluate("""() => { const run = document.getElementById('runScan')
                              run.click()
                              run.click() }""")
    assert 'Resume' in get('#runScan').inner_text()
    click('#stopScan')
    assert get('#coverage').inner_text() == '0%'
    page.evaluate("""() => { const run = document.getElementById('runScan')
                              run.click()
                              document.querySelector('[data-tab="guide"]').click() }""")
    click('[data-tab="scan"]')
    assert 'Resume' in get('#runScan').inner_text()
    start()
    fits()
    assert '4 prominent violet profiles' in get('#autoSummary').inner_text()
    assert 'No suggestion' in get('#cellResult').inner_text()
    assert '0 / 28' in get('#sweepCount').inner_text()
    click('#redView')
    assert get('#filterQueue').input_value()=='rbc'
    assert 'possible centres' in get('#redNote').inner_text()
    click('#nextMark')
    assert 'RBC candidate' in get('#markName').inner_text()
    assert not get('#tryCell').is_visible()
    page.select_option('#decision','Round RBC')
    click('#saveMark')
    assert 'Round RBC' in get('#labelTotals').inner_text()
    click('#undoMark')
    assert not get('#fieldTotals').is_visible()
    click('#resumeSweep')
    assert get('#tilePick').input_value()=='0'
    fits()
    get('#cropWidth').press('Home')
    assert get('#sweepToggle').is_disabled()
    click('#cropReset')
    click('#sweepToggle')
    assert get('#tilePick').input_value()=='1'
    click('#sweepSkip')
    assert get('#tilePick').input_value()=='2'
    assert '1 / 28' in get('#sweepCount').inner_text()
    page.select_option('#tilePick','0')
    assert get('#sweepToggle').inner_text()=='Reopen tile'
    click('#sweepToggle')
    click('#sweepToggle')
    click('#detailCrop',position={'x':55,'y':60})
    click('#flagReturn')
    assert '1 to revisit' in get('#returnCount').inner_text()
    click('#returnNext')
    r=report()
    d=r['route'][0]['field']
    assert r['version']=='0.6.0' and r['remainingRevisits']==1
    assert d['visualCheck']=={'checked':1,'total':28,'remaining':27}
    assert d['redMap']['candidates']>100 and r['aggregate']['labelled']==0
    assert len(d['revisitMarkIds'])==1
    assert d['elapsedMs']>0
    click('#openCheck')
    fits()
    click('#runCheck')
    click('#runCheck')
    assert 'cancelled' in get('#checkStatus').inner_text()
    click('#runCheck')
    wait('#saveCheck:visible', timeout=60000)
    with page.expect_download() as event:
        click('#saveCheck')
    assert event.value.suggested_filename=='histofield-check.json'
    checks=json.loads(Path(event.value.path()).read_text())
    print('Repeatability',checks)
    assert checks['identical'] and checks['complete'] and checks['sample']=='blood'
    assert len(checks['runs'])==2 and all(t['elapsedMs']>0 and t['tiles']==28 and
        t['marks']==sum(p['kind']!='manual' for p in d['marks']) for t in checks['runs'])
    click('#closeCheck')
    assert report()==r
    click('#flagReturn')
    assert not get('#returnLine').is_visible()
    print('RBC review, tile sweep, pinning, reopening, zoom guard and flags passed.')
    page.select_option('#filterQueue', 'shape')
    assert 'outline' in get('#markName').inner_text()
    click('#lookUp')
    wait('#guide:visible')
    click('[data-tab="scan"]')
    page.select_option('#filterQueue', 'wbc')
    page.select_option('#decision', 'Lymphocyte')
    click('#saveMark')
    assert 'Lymphocyte' in get('#labelTotals').inner_text()
    click('#undoMark')
    assert not get('#fieldTotals').is_visible()
    click('#nextTile')
    click('#pinHere')
    click('#closeup summary')
    page.set_input_files('#highFile', root / 'blood.jpg')
    wait('#actionNotice:has-text("repeats")')
    # Test manual linkage with a different fixture, without asserting optical registration.
    page.set_input_files('#highFile', root / 'renal.jpg')
    wait('#highView:visible')
    click('#highView')
    click('#swapCrop')
    page.select_option('#decision', 'Unresolved')
    click('#saveMark')
    r = report()
    data = r['route'][0]['field']
    assert data['coverage']['scanned'] == 2348*1368
    assert data['coverage']['done'] == 28
    assert data['marks'][-1]['closer']['objective'] == '40'
    assert data['marks'][-1]['decision'] == 'Unresolved'
    assert r['aggregate']['labelled'] == 0
    print('Offline opening, four widths, pause, cancel, review, closer photo and export passed.')
    click('#stageMode')
    page.select_option('#rowCount','2')
    page.select_option('#colCount','3')
    click('#makeGrid')
    page.set_input_files('#scFile', root / 'renal.jpg')
    ready()
    page.select_option('#scanPrep', 'tissue')
    page.select_option('#scanLens', '4')
    start()
    fits()
    assert not get('#tryCell').is_visible()
    click('#resumeSweep')
    click('#sweepToggle')
    click('#pinHere')
    page.select_option('#decision', 'Large profile')
    click('#saveMark')
    page.select_option('#filterQueue','manual')
    click('#flagReturn')
    click('#nextSlot')
    click('#stageBack')
    wait('#scReview:visible')
    assert get('#flagReturn').get_attribute('aria-pressed')=='true'
    assert '1 / ' in get('#sweepCount').inner_text()
    assert 'Large profile' in get('#markName').inner_text()
    click('#flagReturn')
    click('#nextSlot')
    page.set_input_files('#scFile',root / 'renal.jpg')
    wait('#scanAlert:visible')
    assert 'repeat field 1' in get('#scanAlert').inner_text()
    page.set_input_files('#scFile',root / 'fat.jpg')
    start()
    r=report()
    assert r['positionsScanned']==2 and r['positions']==6
    assert r['aggregate']['labelled']==1
    assert [a['column'] for a in r['route']]==[1,2,3,3,2,1]
    assert r['route'][1]['field']['tally']['attention']>0
    click('#gridSlots button:first-child')
    wait('#scReview:visible')
    assert 'Large profile' in get('#labelTotals').inner_text()
    click('#oneMode')
    wait('#scReview:visible')
    assert 'Peripheral blood film' in get('#fieldName').inner_text()
    click('#changeField')
    page.select_option('#scanLens','10')
    start()
    assert 'Low power' in get('#cellResult').inner_text()
    click('#scClear')
    assert not get('#scExport').is_enabled()
    print('Stage route, repeated field check, 4× and 10× settings, restore and clear passed.')
    click('[data-tab="lab"]')
    click('#samplefilm')
    wait('#sampleSource:has-text("blood")')
    click('#sendScan')
    ready()
    assert get('#scanPrep').input_value()=='film'
    for sample in ('gut','inf','steat'):
        page.select_option('#scanSample',sample)
        start()
        assert not get('#cellResult').is_visible()
        click('#changeField')
    assert not errors, errors
    assert not requests, requests
    print('Lab transfer, all six photos, zero network requests and no page errors passed.')
    browser.close()
