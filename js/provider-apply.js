/* TandagFix provider application: collects every required field, uploads documents to the
   private provider-documents bucket, then submits through submit_provider_application
   (SETUP-SUPABASE-V4.sql). The database re-checks every requirement. */
(() => {
  const $ = id => document.getElementById(id);
  const BUCKET = 'provider-documents';
  const MAX_BYTES = 5e6;
  const client = () => window.tandagfixClient || null;
  const val = id => ($(id)?.value || '').trim();
  const checked = id => !!$(id)?.checked;
  const picked = (id, max) => Array.from($(id)?.files || []).slice(0, max);
  const safeName = n => n.replace(/[^\w.\-]/g, '_');
  const setMsg = (msg, isError = false) => {
    const el = $('providerAppStatus'); if (!el) return;
    el.textContent = msg; el.style.borderColor = isError ? '#c33' : '';
  };

  async function currentUser() {
    const c = client(); if (!c) return null;
    const { data } = await c.auth.getSession();
    return data?.session?.user || null;
  }

  function fileProblem(f) {
    if (f.size > MAX_BYTES) return `${f.name} is larger than 5 MB.`;
    if (!(f.type.startsWith('image/') || f.type === 'application/pdf')) return `${f.name} must be an image or PDF.`;
    return null;
  }

  function prefill(user) {
    if (user?.email && !val('appEmail')) $('appEmail').value = user.email;
    const name = $('fullName')?.value.trim();
    if (name && !val('appName')) $('appName').value = name;
  }

  function reset() {
    document.querySelectorAll('#providerAppBox input, #providerAppBox textarea, #providerAppBox select').forEach(el => {
      if (el.type === 'file' || el.type === 'checkbox') { el.value = ''; el.checked = false; }
      else if (el.tagName === 'SELECT') el.selectedIndex = 0;
      else el.value = '';
    });
    if ($('appYears')) $('appYears').value = '0';
  }

  async function refresh() {
    const c = client(), user = await currentUser(), btn = $('applyProviderBtn'), box = $('providerAppBox');
    if (!c || !user) { setMsg('Sign in to apply as a provider.'); if (btn) btn.disabled = true; return; }
    const role = window.tandagfixRole;
    if (role === 'provider') { setMsg('Approved. Your provider account is active.'); box?.classList.add('hidden'); return; }
    if (role === 'admin') { setMsg('Admin account.'); box?.classList.add('hidden'); return; }
    box?.classList.remove('hidden');
    prefill(user);
    const { data, error } = await c.from('provider_applications')
      .select('status, rejection_reason').eq('user_id', user.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (error) return setMsg('Could not load application status: ' + error.message, true);
    const st = data?.status;
    if (!st) setMsg('Not applied. Complete every section below to apply.');
    else if (st === 'Pending') setMsg('Application pending admin review.');
    else if (st === 'Rejected') setMsg('Application was not approved.' + (data.rejection_reason ? ' Reason: ' + data.rejection_reason : ' You may apply again with updated details.'));
    else setMsg('Approved.');
    if (btn) btn.disabled = st === 'Pending';
  }

  async function submit() {
    const c = client(), user = await currentUser();
    if (!c || !user) return setMsg('Sign in first.', true);

    const selfie = picked('appSelfie', 1), clearance = picked('appClearance', 1);
    const photos = picked('appPhotos', 6), certs = picked('appCerts', 5), dti = picked('appDti', 1);
    if (!selfie.length) return setMsg('Add a selfie holding your valid ID.', true);
    if (!clearance.length) return setMsg('Add your NBI or police clearance.', true);
    if (!val('appClearanceDate')) return setMsg('Enter the date your clearance was issued.', true);
    if (photos.length < 2) return setMsg('Add at least two photos of your past work.', true);

    const uploads = [
      ...selfie.map(f => ['selfie', f]),
      ...clearance.map(f => ['clearance', f]),
      ...photos.map(f => ['work_photo', f]),
      ...certs.map(f => ['certificate', f]),
      ...dti.map(f => ['dti_registration', f]),
    ];
    for (const [, f] of uploads) {
      const problem = fileProblem(f);
      if (problem) return setMsg(problem, true);
    }

    const app = {
      full_name: val('appName'), email: val('appEmail'),
      contact: val('appContact').replace(/[\s-]/g, ''), barangay: val('appBarangay'),
      age_confirmed: checked('appAge'),
      trade: val('appTrade'), services: val('appServices'),
      years_experience: Number(val('appYears') || 0),
      service_areas: val('appAreas'), availability: val('appAvailability'),
      urgent_jobs: checked('appUrgent'),
      starting_rate: Number(val('appRate') || 0), payout_method: val('appPayout'),
      dti_number: val('appDtiNumber'), tin: val('appTin'),
      reference_contacts: [
        { name: val('appRef1Name'), contact: val('appRef1Contact') },
        { name: val('appRef2Name'), contact: val('appRef2Contact') },
      ],
      consent_background: checked('appConsentBg'), consent_privacy: checked('appConsentPrivacy'),
      consent_conduct: checked('appConsentConduct'), consent_commission: checked('appConsentCommission'),
      consent_public_profile: checked('appConsentPublic'),
    };

    const btn = $('applyProviderBtn'); btn.disabled = true;
    const uploaded = [];
    try {
      const docs = [];
      setMsg('Uploading documents…');
      for (const [type, f] of uploads) {
        const path = `${user.id}/${type}/${Date.now()}-${safeName(f.name)}`;
        const { error } = await c.storage.from(BUCKET).upload(path, f, { contentType: f.type });
        if (error) throw new Error(`Upload failed for ${f.name}: ${error.message}`);
        uploaded.push(path);
        docs.push({ doc_type: type, file_path: path, issued_on: type === 'clearance' ? val('appClearanceDate') : null });
      }
      setMsg('Submitting application…');
      const { error } = await c.rpc('submit_provider_application', { p_app: app, p_docs: docs });
      if (error) throw new Error(error.message);
      reset();
      setMsg('Application submitted. An admin will review it.');
      await refresh();
    } catch (err) {
      if (uploaded.length) await c.storage.from(BUCKET).remove(uploaded);
      setMsg(err.message, true);
    } finally {
      if (btn && !btn.disabled) btn.disabled = false;
    }
  }

  $('applyProviderBtn')?.addEventListener('click', submit);
  window.TFProviderApply = { refresh };
})();
