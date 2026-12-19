from playwright.sync_api import sync_playwright
from pathlib import Path
import json, os
from PIL import Image
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,args=["--no-sandbox","--disable-dev-shm-usage"])
 page=b.new_page(viewport={"width":390,"height":844},accept_downloads=True)
 errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
 base=os.getenv("ACADEMY_TEST_URL","http://127.0.0.1:8766")
 for route in ["/","/academy/","/help/","/help/first-live/","/help/tiktok-live/","/help/obs-setup/","/help/gift-policy/","/help/tiktok-shop/","/help/leaderboards/","/help/troubleshooting/","/help/operator-setup/","/academy/levels/","/academy/practice/"]:
  res=page.goto(base+route);assert res.status==200,route
  assert page.locator("h1:visible").count()==1,route
  assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),route
 page.goto(base+"/academy/");page.locator('[data-check="0"]').check();page.reload();assert page.locator('[data-check="0"]').is_checked()
 page.screenshot(path="/tmp/lm-academy.png",full_page=True)
 page.goto(base+"/help/");page.fill("#guideSearch","obs");assert page.locator("[data-guide]:visible").count()>=1;page.fill("#guideSearch","zzzzzz");assert page.locator("[data-guide]:visible").count()==0
 page.goto(base+"/academy/practice/");page.click("#start");page.click('[data-event="lime"]');page.click('[data-event="gift"]');page.click('[data-event="sale"]');assert page.locator("#limeScore").inner_text()=="1";assert page.locator("#gifts").inner_text()=="1";assert page.locator("#sales").inner_text()=="$20.00";page.click('[data-event="refund"]');assert page.locator("#sales").inner_text()=="$0.00";page.click("#pause");assert page.locator('[data-event="like"]').is_disabled();page.click("#start");page.click('[data-event="sale"]');
 with page.expect_download() as d:page.click("#report")
 report=json.loads(Path(d.value.path()).read_text());assert report["netSampleSalesUSD"]==20 and report["freeChatLeaderboard"]=={"NovaKid":1}
 page.screenshot(path="/tmp/lm-practice.png",full_page=True)
 page.goto(base+"/academy/levels/");page.fill("#username","@HahzTest");assert page.get_by_role("button",name="Take quiz").nth(1).is_disabled();page.get_by_role("button",name="Take quiz").first.click()
 for j in range(3):page.locator(f'input[name="q{j}"][value="0"]').check()
 page.click('button[form="quizForm"]');assert "try again" in page.locator("#quizFeedback").inner_text()
 for i,answers in enumerate([[1,2,0],[1,0,2],[1,0,1],[2,0,1]]):
  if i:page.locator("#levels .tile").nth(i).get_by_role("button",name="Take quiz").click()
  for j,v in enumerate(answers):page.locator(f'input[name="q{j}"][value="{v}"]').check()
  page.click('button[form="quizForm"]');assert "Passed!" in page.locator("#quizFeedback").inner_text()
  with page.expect_download() as d:page.click("#downloadBadge")
  assert Image.open(d.value.path()).size==(1080,1920)
 page.screenshot(path="/tmp/lm-levels.png",full_page=True)
 page.reload();assert "4 of 4" in page.locator("#levelProgress").inner_text()
 page.fill("#username","@AnotherUser");assert "0 of 4" in page.locator("#levelProgress").inner_text()
 assert not errors,errors
 b.close()
 print("PASS: 13 pages mobile overflow + navigation; progress persistence; search; practice simulation/pause/refunds/report; 4 quizzes; 4 PNGs 1080x1920; username isolation; no browser errors.")
