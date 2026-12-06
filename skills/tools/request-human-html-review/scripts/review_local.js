// Local review-server adapter. Hosted consumers provide their own callbacks.
if (window.top === window) {
  const endpoint = __ENDPOINT__;
  const reviewOptions = typeof __REVIEW_OPTIONS__ === 'undefined' ? {} : __REVIEW_OPTIONS__;
  const saveDraft = async payload => {
    const response = await fetch(`${endpoint}/draft`, {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload), keepalive: true,
    });
    if (!response.ok) throw new Error(await response.text());
  };
  const renderDone = (title, message) => {
    document.documentElement.innerHTML = `<head><title>${title}</title></head><body style="font:16px/1.5 system-ui;padding:3rem"><h1>${title}</h1><p>${message}</p></body>`;
    if (reviewOptions.return_url) {
      const link = document.createElement('a');
      link.href = reviewOptions.return_url;
      link.textContent = 'Return';
      document.body.lastElementChild.append(' ', link);
    }
  };
  const openVerdictModal = api => {
    const count = api.getComments().length;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:16px;font:14px/1.45 system-ui,-apple-system,sans-serif';
    const card = document.createElement('div');
    card.style.cssText = 'background:#fff;color:#0f172a;border-radius:12px;max-width:460px;width:100%;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,.3);display:flex;flex-direction:column;gap:12px';
    card.innerHTML = `<h2 style="margin:0;font-size:17px">Submit HTML Review</h2><p style="margin:0;color:#475569;font-size:13px">${count} pinned comment${count === 1 ? '' : 's'}.</p><textarea rows="3" placeholder="Optional summary (required if requesting changes with no comments)..." style="width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit"></textarea><div class="sr-v-err" role="alert" style="color:#dc2626;font-size:12px;min-height:16px"></div><div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap"><button type="button" data-act="back" style="padding:7px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;cursor:pointer">Keep Annotating</button><button type="button" data-act="changes" style="padding:7px 12px;border:1px solid #dc2626;border-radius:8px;background:#fff;color:#dc2626;cursor:pointer;font-weight:600">Request Changes</button><button type="button" data-act="approve" style="padding:7px 14px;border:1px solid #15803d;border-radius:8px;background:#15803d;color:#fff;cursor:pointer;font-weight:600">Approve</button></div>`;
    host.append(card);
    document.body.append(host);
    const textarea = card.querySelector('textarea');
    const errEl = card.querySelector('.sr-v-err');
    const buttons = [...card.querySelectorAll('button')];
    let busy = false;
    card.addEventListener('click', async event => {
      const btn = event.target.closest('button[data-act]');
      if (!btn || busy) return;
      if (btn.dataset.act === 'back') {
        host.remove();
        api.resume();
        return;
      }
      const approved = btn.dataset.act === 'approve';
      const summary = textarea.value.trim();
      if (!approved && !summary && count === 0) {
        errEl.textContent = 'Requesting changes requires a summary or at least one comment.';
        return;
      }
      busy = true;
      errEl.textContent = '';
      buttons.forEach(b => { b.disabled = true; });
      try {
        const response = await fetch(`${endpoint}/submit`, {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({approved, ...(summary ? {summary} : {})}),
        });
        if (!response.ok) throw new Error(await response.text());
        host.remove();
        renderDone(approved ? 'Review approved' : 'Changes requested', reviewOptions.return_url ? 'Review submitted.' : 'You can close this tab.');
      } catch (error) {
        busy = false;
        buttons.forEach(b => { b.disabled = false; });
        errEl.textContent = error.message || String(error);
      }
    });
    textarea.focus();
  };
  createHtmlReview({
    initialComments: __INITIAL_COMMENTS__,
    saveDraft,
    requireSavedComment: !reviewOptions.verdict,
    flushOnPageHide(payload) {
      const body = JSON.stringify(payload);
      const queued = navigator.sendBeacon && navigator.sendBeacon(`${endpoint}/draft`, new Blob([body], {type: 'application/json'}));
      if (!queued) return saveDraft(payload);
    },
    async onFinish(action, api) {
      if (action === 'submit' && reviewOptions.verdict) {
        openVerdictModal(api);
        return;
      }
      const response = await fetch(`${endpoint}/${action}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'});
      if (!response.ok) throw new Error(await response.text());
      renderDone(
        `Review ${action === 'submit' ? 'submitted' : 'cancelled'}`,
        reviewOptions.return_url ? `Review ${action === 'submit' ? 'submitted' : 'cancelled'}.` : 'You can close this tab.',
      );
    },
  });
}
