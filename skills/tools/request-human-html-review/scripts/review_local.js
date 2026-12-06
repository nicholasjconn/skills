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
    host.style.cssText = 'all:initial!important;display:block!important;position:fixed!important';
    const shadow = host.attachShadow({mode: 'open'});
    shadow.innerHTML = `<style>:host{all:initial;display:block}dialog{box-sizing:border-box;border:0;border-radius:12px;max-width:460px;width:calc(100% - 32px);padding:20px;background:#fff;color:#0f172a;text-align:left;text-transform:none;box-shadow:0 20px 50px rgba(15,23,42,.3);font:14px/1.45 system-ui,-apple-system,sans-serif}dialog::backdrop{background:rgba(15,23,42,.55)}h2{margin:0 0 6px;font-size:17px}p{margin:0 0 12px;color:#475569;font-size:13px}textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cbd5e1;border-radius:8px;font:inherit}.err{color:#dc2626;font-size:12px;min-height:16px;margin:8px 0}.row{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}button{padding:7px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#0f172a;cursor:pointer;font:inherit}button[data-act=changes]{border-color:#dc2626;color:#dc2626;font-weight:600}button[data-act=approve]{border-color:#15803d;background:#15803d;color:#fff;font-weight:600;padding:7px 14px}</style><dialog><h2>Submit HTML Review</h2><p>${count} pinned comment${count === 1 ? '' : 's'}.</p><textarea rows="3" placeholder="Optional summary (required if requesting changes with no comments)..."></textarea><div class="err" role="alert"></div><div class="row"><button type="button" data-act="back">Keep Annotating</button><button type="button" data-act="changes">Request Changes</button><button type="button" data-act="approve">Approve</button></div></dialog>`;
    (document.body || document.documentElement).append(host);
    const dialog = shadow.querySelector('dialog');
    const textarea = shadow.querySelector('textarea');
    const errEl = shadow.querySelector('.err');
    const buttons = [...shadow.querySelectorAll('button')];
    let busy = false;
    let done = false;
    const dismiss = () => {
      if (done) return;
      done = true;
      if (dialog.open) dialog.close();
      host.remove();
      api.resume();
    };
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!busy) dismiss();
    });
    dialog.addEventListener('close', () => {
      if (done) return;
      if (busy) {
        if (dialog.isConnected && !dialog.open) {
          dialog.showModal();
          textarea.focus();
        }
      } else dismiss();
    });
    dialog.addEventListener('click', async event => {
      const btn = event.target.closest('button[data-act]');
      if (!btn || busy) return;
      if (btn.dataset.act === 'back') return dismiss();
      const approved = btn.dataset.act === 'approve';
      const summary = textarea.value.trim();
      busy = true;
      errEl.textContent = '';
      buttons.forEach(b => { b.disabled = true; });
      try {
        const response = await fetch(`${endpoint}/submit`, {
          method: 'POST', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({approved, ...(summary ? {summary} : {})}),
        });
        if (!response.ok) throw new Error(await response.text());
        done = true;
        if (dialog.open) dialog.close();
        host.remove();
        renderDone(approved ? 'Review approved' : 'Changes requested', reviewOptions.return_url ? 'Review submitted.' : 'You can close this tab.');
      } catch (error) {
        busy = false;
        buttons.forEach(b => { b.disabled = false; });
        errEl.textContent = error.message || String(error);
      }
    });
    dialog.showModal();
    textarea.focus();
  };
  createHtmlReview({
    initialComments: __INITIAL_COMMENTS__,
    saveDraft,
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
