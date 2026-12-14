// Run with playwright-cli from the repository root.
async (page) => {
  await page.goto('about:blank');
  await page.setContent('<p>Review fixture</p>');
  await page.addScriptTag({path: 'skills/tools/request-human-html-review/scripts/review_geometry.js'});
  await page.addScriptTag({path: 'skills/tools/request-human-html-review/scripts/review_overlay.js'});
  await page.evaluate(() => {
    window.failSave = true;
    window.api = createHtmlReview({
      saveDraft: patch => {
        if (window.failSave) throw new Error('Disk full');
        window.saved = patch;
      },
      onFinish: () => { throw new Error('Host callback failed'); },
    });
    window.api.addComment({id: 'draft', comment: 'Keep this feedback'});
  });

  const failure = await page.evaluate(async () => {
    try { await window.api.flush(); }
    catch (error) { return error.message; }
  });
  if (failure !== 'Disk full') throw new Error('Expected a save failure');
  if (!(await page.locator('.sr-status').textContent()).includes('Disk full')) {
    throw new Error('Save failure was not displayed');
  }
  await page.evaluate(async () => { window.failSave = false; await window.api.flush(); });
  if (await page.locator('.sr-status').textContent()) throw new Error('Retry retained the save error');
  if (await page.evaluate(() => window.saved.comments[0].comment) !== 'Keep this feedback') {
    throw new Error('Retry lost pending feedback');
  }

  await page.getByRole('button', {name: 'Send review comments', exact: true}).click();
  await page.getByRole('status').filter({hasText: 'Host callback failed'}).waitFor();
  await page.evaluate(() => window.api.flush());
  if (!(await page.locator('.sr-status').textContent()).includes('Host callback failed')) {
    throw new Error('Saving cleared an unrelated callback error');
  }

  await page.goto('about:blank');
  await page.setContent('<dialog id="host"><p id="target">Review target</p></dialog>');
  await page.evaluate(() => document.querySelector('#host').showModal());
  await page.addScriptTag({path: 'skills/tools/request-human-html-review/scripts/review_geometry.js'});
  await page.addScriptTag({path: 'skills/tools/request-human-html-review/scripts/review_overlay.js'});
  await page.evaluate(() => {
    window.failSave = true;
    window.api = createHtmlReview({
      submitRequiresPersistence: false,
      flushOnPageHide: () => { window.uploaded = true; },
      saveDraft: () => { if (window.failSave) throw new Error('Disk full'); },
      onFinish: () => {},
    });
    window.api.addComment({
      id: 'modal-draft', comment: 'Keep modal feedback', target_type: 'element',
      element: {css_selector: '#target'}, anchor: {x: 30, y: 100}, anchor_coordinate_space: 'viewport',
    });
  });
  await page.getByRole('button', {name: 'Open comment 1', exact: true}).waitFor({state: 'visible'});
  await page.getByRole('button', {name: 'Send review comments', exact: true}).click();
  await page.locator('.sr-send').waitFor({state: 'hidden'});
  await page.getByRole('status').filter({hasText: 'Disk full'}).waitFor({state: 'visible'});
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    if (window.uploaded) throw new Error('Page hide revived a submitted draft');
    document.querySelector('#host').close();
  });
  // Allow the modal observer and its scheduled placement update to run.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('status').filter({hasText: 'Disk full'}).waitFor({state: 'visible'});
  if (await page.locator('.sr-send').isVisible()) throw new Error('Modal close reopened completed controls');
  if (await page.locator('.steward-review-pin:visible, .steward-review-highlight:visible, .steward-review-popup:visible').count()) {
    throw new Error('Modal close reopened completed annotations');
  }
  if (await page.evaluate(() => window.api.getComments()[0]?.comment) !== 'Keep modal feedback') {
    throw new Error('Modal close lost feedback');
  }
  await page.evaluate(() => { window.failSave = false; window.api.resume(); });
  await page.getByRole('button', {name: 'Send review comments', exact: true}).click();
  await page.locator('.sr-send').waitFor({state: 'hidden'});
  if (await page.getByRole('status').filter({hasText: 'Disk full'}).isVisible()) {
    throw new Error('Successful resumed save retained a warning');
  }

  // A host can open History to free storage even while ordinary actions are blocked.
  for (const allowClose of [false, true]) {
    await page.goto('about:blank');
    await page.setContent('<p>Review fixture</p>');
    await page.addScriptTag({path: 'skills/tools/request-human-html-review/scripts/review_geometry.js'});
    await page.addScriptTag({path: 'skills/tools/request-human-html-review/scripts/review_overlay.js'});
    await page.evaluate(allowClose => {
      window.calls = [];
      window.failure = 'Storage full';
      window.api = createHtmlReview({
        ...(allowClose ? {closeRequiresPersistence: false} : {}),
        saveDraft: patch => {
          if (window.failure === undefined) return Promise.reject();
          if (window.failure) throw new Error(window.failure);
          window.saved = patch;
        },
        flushOnPageHide: patch => { window.lastChance = patch; },
        actions: [
          {label: 'Archive', run: () => window.calls.push('archive')},
          {label: 'History', requiresPersistence: false, run: () => {
            if (window.failHistory) throw new Error('History unavailable');
            window.calls.push('history');
          }},
        ],
        onFinish: action => window.calls.push(action),
      });
      window.api.addComment({id: 'pending', comment: 'Recover me'});
    }, allowClose);
    const button = name => page.getByRole('button', {name, exact: true});
    const warning = text => page.getByRole('status').filter({hasText: text}).waitFor();
    await button('Archive').click();
    await warning('Storage full');
    await page.evaluate(() => { window.failure = undefined; window.failHistory = true; });
    await button('History').click();
    await warning('History unavailable');
    await warning('Draft was not saved');
    await page.evaluate(() => { window.failure = 'Still full'; window.failHistory = false; });
    await button('History').click();
    await warning('Still full');
    await page.evaluate(async () => {
      if (window.calls.join() !== 'history') throw new Error('Only History should run after a failed save');
      const error = await window.api.suspend(null).then(() => null, e => e.message);
      if (error !== 'Still full') throw new Error('Default suspend bypassed persistence');
    });
    await button('History').waitFor({state: 'visible'});
    await page.evaluate(() => window.api.suspend({requirePersistence: false}));
    await button('History').waitFor({state: 'hidden'});
    await page.evaluate(() => window.api.resume());
    await warning('Still full');
    await page.evaluate(() => { window.failure = 'Cannot save on submit'; });
    await button('Send review comments').click();
    await warning('Cannot save on submit');
    await page.evaluate(() => { window.failure = 'Cannot save on close'; });
    await button('Cancel review').click();
    await warning('Cannot save on close');
    if (allowClose) {
      await button('History').waitFor({state: 'hidden'});
      await page.evaluate(() => {
        window.dispatchEvent(new Event('pagehide'));
        if (window.lastChance?.comments[0]?.comment !== 'Recover me') throw new Error('Page hide lost a closed draft');
        window.api.resume();
      });
    }
    await page.evaluate(async allowClose => {
      if (window.calls.join() !== (allowClose ? 'history,cancel' : 'history')) throw new Error('Unexpected callbacks: ' + window.calls);
      window.failure = null;
      await window.api.flush();
      if (window.saved.comments[0].comment !== 'Recover me') throw new Error('Recovery lost pending feedback');
    }, allowClose);
  }

  return 'PASS: recovery actions, close, suspend, save retry, retained feedback, callback errors, and completion warning across modal close and resume';
}
