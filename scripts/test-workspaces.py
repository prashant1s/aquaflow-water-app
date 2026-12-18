"""End-to-end check using local Auth and Firestore emulators and an isolated mobile viewport."""
import json, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

APP = 'http://127.0.0.1:3107'
DB = 'http://127.0.0.1:8080/v1/projects/demo-aquaflow/databases/(default)/documents/'
AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-only'
suffix = str(time.time_ns())
password = 'local-demo-' + suffix

def call(url, body=None, token='owner', method='POST'):
    req = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(),
        headers={'Content-Type':'application/json','Authorization':'Bearer ' + token}, method=method)
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.load(r)

def email(role):
    return f'{role}-{suffix}@example.test'

def button(page, name):
    return page.get_by_role("button", name=name, exact=True)

def login(page, role):
    page.locator('[name=email]').fill(email(role))
    page.locator('[name=password]').fill(password)
    button(page,'Sign in').click()

def registration(page, role):
    if role=='dealer':
        page.locator('.access-tabs button').nth(1).click()
        button(page,'Apply for a dealer account').click()
        page.locator('[name=city]').fill("Chennai")
    else:
        button(page,'Create an account').click()
    for key, value in {'name':'River Traders' if role=='dealer' else 'Arun Demo','phone':'9000000000','email':email(role),'password':password}.items():
        page.locator('[name='+key+']').fill(value)
    page.locator('.account-form button').click()

def order(page, dealer=False):
    page.locator('.product-card .add-button').first.click()
    page.locator('.cart-button').click()
    button(page, 'Continue to checkout').click()
    page.locator('.address-map.leaflet-container').wait_for()
    page.locator('.address-map').click(position={'x':120, 'y':120})
    page.get_by_text('Delivery pin ·',exact=False).wait_for()
    page.get_by_label('Delivery address', exact=True).fill('12 River Road, Chennai')
    button(page, 'Continue to payment').click()
    button(page,'Place order').click()
    page.locator('.success-order strong').wait_for()
    oid = page.locator('.success-order strong').inner_text()
    button(page,'Track your order').click()
    page.locator('.order-card').filter(has_text=oid).wait_for()
    doc = call(DB+'orders/'+oid,method='GET')['fields']
    assert doc['kind']['stringValue']==('Dealer' if dealer else 'Retail')
    assert doc['items']['arrayValue']['values'][0]['mapValue']['fields']['quantity']['integerValue']==('5' if dealer else '1')
    assert doc['pin']['mapValue']['fields']['lat']
    return oid

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    pages = {}
    def new(name, path='', mobile=False):
        p = browser.new_page(viewport={'width':390,'height':844} if mobile else {'width':1440,'height':940})
        pages[name]=p
        p.set_default_timeout(12000)
        p.on("pageerror",lambda e: print('page error:',str(e)[:250],flush=True))
        p.route('**/*', lambda route: route.continue_() if route.request.url.startswith(('http://127.0.0.1:', 'http://localhost:', 'data:', 'blob:')) else route.abort())
        p.goto(APP+path,timeout=90000)
        p.locator('.account-form').wait_for()
        return p
    try:
        user=call(AUTH,{'email':email('admin'),'password':password,'returnSecureToken':True})
        call(DB+'users/'+user['localId'],{'fields':{'name':{'stringValue':'Local Admin'},'role':{'stringValue':'admin'}}},method='PATCH')
        admin = new('admin','/admin')
        login(admin,'admin')
        admin.get_by_text('Store dashboard').wait_for()
        mobile = new('customer',mobile=True)
        registration(mobile,'customer')
        mobile.locator('.product-card').first.wait_for()
        button(mobile,'Toggle dark mode').click()
        mobile.locator('.product-image').first.click()
        button(mobile,'Zoom product image').click()
        button(mobile,'Reset zoom').click()
        mobile.locator('.modal-close').click()
        oid=order(mobile)
        admin.locator('.table-row').filter(has_text=oid).wait_for()
        print('Synced customer order',oid,flush=True)
        admin.locator('.side-nav button').nth(1).click()
        admin.locator('.order-admin-row').filter(has_text=oid).get_by_role('button').click()
        mobile.locator('.order-card').filter(has_text='Confirmed').wait_for()
        mobile.locator('.mobile-nav button').nth(3).click()
        button(mobile,'Schedule a visit').click()
        mobile.locator('[name=device]').select_option(index=3)
        button(mobile,'Confirm booking').click()
        mobile.locator('.ticket-grid article').first.wait_for()
        admin.locator('.side-nav button').nth(3).click()
        admin.locator('.service-board article').filter(has_text="Halo Smart RO").get_by_text('Start',exact=True).first.click()
        mobile.locator('.ticket-grid article').filter(has_text='In progress').wait_for()
        print('Order status and service sync passed',flush=True)
        dealer = new('dealer')
        registration(dealer,'dealer')
        dealer.get_by_text('Awaiting approval').wait_for()
        admin.locator('.side-nav button').nth(2).click()
        admin.locator('.dealer-list article').filter(has_text='River Traders').get_by_text('Approve',exact=True).first.click()
        dealer.locator('.dealer-banner').wait_for()
        button(dealer,'Account').click()
        button(dealer,'Sign out').click()
        dealer.locator('.access-tabs button').nth(1).click()
        login(dealer,'dealer')
        dealer.locator('.dealer-banner').wait_for()
        oid=order(dealer,True)
        admin.locator('.side-nav button').nth(1).click()
        admin.locator('.order-admin-row').filter(has_text=oid).wait_for()
        print('Approved dealer, separate login and bulk order passed',oid,flush=True)
        for name,p in pages.items():
            assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), name
        print('All checks passed',flush=True)
    except Exception:
        for name,p in pages.items():
            print(name,p.locator('body').inner_text()[-470:],flush=True)
            p.screenshot(path='release/'+name+'-test.png')
        raise
    finally:
        browser.close()
