import { test, expect } from '@playwright/test';
import { signUpAndOnboard, freshEmail } from './helpers';

test('new learner has one lesson action, an optional foundation path and an audio diagnostic',async({page},testInfo)=>{
  test.setTimeout(90000);
  await signUpAndOnboard(page,{displayName:'Mina Noor',email:freshEmail('foundations')});
  await expect(page.getByRole('heading',{name:'Welcome, Mina Noor'})).toBeVisible();
  await expect(page.locator('main a[href^="/learn?lesson="]')).toHaveCount(1);
  // Sonner pauses a toast while the pointer rests on it (the last tap can land there).
  await page.mouse.move(0,0);
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 10000 });
  await page.screenshot({path:testInfo.outputPath('new-learner-dashboard.png'),fullPage:true});
  await page.goto('/learn');
  if(testInfo.project.name==='mobile-viewport') {
    await page.setViewportSize({width:320,height:740});
    await expect(page.getByRole('region',{name:'Choose your starting point'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await page.screenshot({path:testInfo.outputPath('foundation-path-320px.png'),fullPage:true});
  }
  await page.getByRole('button',{name:'I know the basics: skip in future plans'}).click();
  await expect(page.getByRole('button',{name:'Include basics in my plan'})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button',{name:'Include basics in my plan'})).toBeVisible();
  await page.getByRole('button',{name:'Check my basics'}).click();
  await expect(page.getByText('Optional starting-point diagnostic')).toBeVisible();
  const diagnostic=page.locator('[data-slot="card"]',{hasText:'Already Know the Basics?'});
  await diagnostic.getByRole('button').click();
  await expect(page.getByRole('button',{name:'Play question audio'})).toBeVisible();
  await expect(page.getByText('siebzehn',{exact:false})).toHaveCount(0);
  await expect(page.getByText('Self-check:',{exact:false})).toContainText('four Unit 0 micro-lessons');
  await page.screenshot({path:testInfo.outputPath('foundation-diagnostic.png'),fullPage:true});
});

test('mobile controls clear a representative hosting badge without hiding it',async({page},testInfo)=>{
  test.skip(testInfo.project.name!=='mobile-viewport','Mobile hosting-overlay regression');
  await signUpAndOnboard(page,{displayName:'Mobile Mina',email:freshEmail('badge')});
  await page.evaluate(()=>{
    const badge=document.createElement('div'); badge.id='hosting-badge-fixture'; badge.textContent='Hosting badge';
    Object.assign(badge.style,{position:'fixed',bottom:'12px',right:'12px',width:'170px',height:'48px',zIndex:'99999',background:'#eee',color:'#111'});
    document.body.append(badge);
  });
  const badge=await page.locator('#hosting-badge-fixture').boundingBox();
  const nav=page.getByRole('navigation',{name:'Primary'});
  const box=await nav.boundingBox();
  expect(box.y+box.height).toBeLessThan(badge.y);
  await nav.getByRole('button',{name:'More',exact:true}).click();
  await expect(page.getByRole('link',{name:'Vocabulary',exact:true})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('mobile-badge-clearance.png'),fullPage:true});
});
