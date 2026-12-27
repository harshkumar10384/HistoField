"""Produce the reference measurements from decoded pixels in the selected Chromium version."""
from pathlib import Path
import os, json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or None)
    page=browser.new_page(offline=True)
    for s in ('fieldWeights','pearlWeights','tissueBank','patterns'):
        page.add_script_tag(path=root/(s+'.js'))
    data=page.evaluate("""async()=>{
        const descriptors={};
        for(const t of TissueBank){
            const im=new Image(); im.src=t.image; await im.decode();
            descriptors[t.id]=PatternEngine.reference(im);
        }
        return descriptors;
    }""")
    (root/'fieldDescriptors.js').write_text('const FieldDescriptors='+json.dumps(data,separators=(',',':'))+';\n')
    browser.close()
