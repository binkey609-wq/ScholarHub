const sessionKey = 'scholarhub_session';
const userKey = 'scholarhub_user';
let session = (() => { try { return JSON.parse(localStorage.getItem(sessionKey) || 'null'); } catch { return null; } })();
if (!session?.access_token) window.location.replace('/login');

const user = (() => { try { return JSON.parse(localStorage.getItem(userKey) || 'null'); } catch { return null; } })();
const toast = document.getElementById('toast');
const sidebar = document.getElementById('sidebar');
const pageTitle = document.getElementById('pageTitle');
const appRoot = document.getElementById('app');
const titles = {home:'Welcome back 👋',aiTutor:'ScholarHub AI Tutor',profile:'My Profile',year:'Year of Study',units:'My Units',combination:'Course Combination',packages:'Packages',referrals:'Refer a Friend',settings:'Settings',help:'Help Center'};
let profile = null;
const themeKey = 'scholarhub_theme';
const compactKey = 'scholarhub_compact';
function applyPreferences() {
  document.body.classList.toggle('dark-mode', localStorage.getItem(themeKey) === 'dark');
  document.body.classList.toggle('compact-mode', localStorage.getItem(compactKey) === 'yes');
}
applyPreferences();

function showToast(message) {
  if (!toast) return;
  toast.textContent = message; toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2800);
}
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { Authorization: 'Bearer ' + session.access_token, ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && session?.refresh_token) {
    try {
      const refreshResponse = await fetch('/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) });
      const refreshed = await refreshResponse.json().catch(() => ({}));
      if (refreshResponse.ok && refreshed.session?.access_token) {
        session = refreshed.session;
        localStorage.setItem(sessionKey, JSON.stringify(session));
        if (refreshed.user) localStorage.setItem(userKey, JSON.stringify(refreshed.user));
        return api(path, options);
      }
    } catch (_) {}
  }
  if (response.status === 401) { localStorage.removeItem(sessionKey); localStorage.removeItem(userKey); window.location.replace('/login'); throw new Error('Your session expired. Please log in again.'); }
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
function shell(title, body) {
  pageTitle.textContent = title;
  appRoot.innerHTML = body + `
    <footer class="scholarhub-social-footer" aria-label="ScholarHub social media links">
      <strong>Follow us on</strong>
      <div class="scholarhub-social-links">
        <a href="https://vm.tiktok.com/ZS9mR3FVH5JEr-DAhoZ/" target="_blank" rel="noopener noreferrer" aria-label="Follow ScholarHub on TikTok" title="TikTok"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.6 7.1a6.8 6.8 0 0 1-4.2-1.5v8.1a6.3 6.3 0 1 1-5.4-6.2v3.3a3 3 0 1 0 2.1 2.9V2.5h3.3c.2 2.1 1.8 3.8 4.2 4.1z"/></svg></a>
        <a href="https://www.facebook.com/profile.php?id=61592215838793" target="_blank" rel="noopener noreferrer" aria-label="Follow ScholarHub on Facebook" title="Facebook"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 21v-8h2.7l.4-3.1h-3.1v-2c0-.9.3-1.5 1.6-1.5h1.7V3.6c-.3 0-1.3-.1-2.5-.1-2.5 0-4.2 1.5-4.2 4.3v2.1H7.3V13h2.8v8z"/></svg></a>
        <a href="mailto:scholarhub254@gmail.com" aria-label="Email ScholarHub" title="Email"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2m9 8 8.5-5.5h-17zM3 17h18V9l-9 5.8L3 9z"/></svg></a>
        <a href="https://www.youtube.com/@ScholarHub254" target="_blank" rel="noopener noreferrer" aria-label="Subscribe to ScholarHub on YouTube" title="YouTube"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8M9.6 15.8V8.2l6.3 3.8z"/></svg></a>
      </div>
    </footer>`;
  sidebar?.classList.remove('open');
}
function materialCard(item) {
  const title=String(item.title||'Untitled resource');
  const searchable=(title+' '+(item.description||'')+' '+(item.unit_id||'')).toLowerCase();
  const category=/(past\s*paper|previous\s*(year|exam)?\s*paper|exam(ination)?\s*paper|end[-\s]*semester\s*(paper|exam)|mid[-\s]*term\s*paper|\bcat\s*[0-9]*\b)/i.test(searchable)?'papers':'notes';
  return '<article class="material library-material" data-material-category="'+category+'" data-material-search="'+esc(searchable)+'" data-material-title="'+esc(title.toLowerCase())+'" data-material-kind="'+(item.is_paid?'premium':'free')+'" data-material-date="'+esc(item.created_at||'')+'"><div class="file-icon">📄</div><div class="material-info"><strong>'+esc(title)+'</strong><span>'+esc(item.description || (item.unit_id?'Unit '+item.unit_id:'Academic resource'))+' · '+(item.created_at?new Date(item.created_at).toLocaleDateString():'Recently added')+'</span></div><span class="notification-count '+(item.is_paid?'library-premium':'library-free')+'">'+(item.is_paid?'Premium access':'Free resource')+'</span><button type="button" class="download-btn'+(item.is_paid?' premium':'')+'" data-open-material="'+esc(item.id)+'">'+(item.is_paid?'View access':'Open resource')+' <span aria-hidden="true">↗</span></button><button type="button" class="material-download-icon" data-download-material="'+esc(item.id)+'" aria-label="Download '+esc(title)+'" title="Download resource"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 5-5m-5 5-5-5M4 17v3h16v-3"/></svg></button></article>';
}
let materialsCache = null;
let materialsCacheAt = 0;
let materialsRequest = null;
async function loadMaterials(forceRefresh = false) {
  const fresh = materialsCache && (Date.now() - materialsCacheAt < 45000);
  if (!forceRefresh && fresh) return materialsCache;
  if (!materialsRequest) {
    materialsRequest = api('/api/materials').then(data => {
      materialsCache = data.materials || [];
      materialsCacheAt = Date.now();
      return materialsCache;
    }).finally(() => { materialsRequest = null; });
  }
  return materialsRequest;
}
async function renderHome() {
  const name = profile?.full_name || user?.user_metadata?.full_name || user?.email || 'Student';
  const course = profile?.course_name || user?.user_metadata?.course || 'Course not set';
  const year = profile?.year_of_study ? 'Year '+profile.year_of_study : (user?.user_metadata?.year_of_study || 'Not set');
  const combo = profile?.combination_name || 'Not set';
  let materials = [];
  try { materials = await loadMaterials(); } catch (e) { showToast(e.message); }
  const photo = profile?.profile_image ? '<img src="'+esc(profile.profile_image)+'" alt="Profile photo" style="width:100%;height:100%;object-fit:cover;border-radius:50%">' : esc(name.split(' ').slice(0,2).map(x=>x[0]||'').join('').toUpperCase());
  shell(titles.home, `
    <div class="portal-welcome"><div class="portal-welcome-copy"><p class="eyebrow light">STUDENT LEARNING PORTAL</p><h2>Welcome back, ${esc(name.split(' ')[0])}</h2><p>Your course, learning resources and academic updates—all in one place.</p><div class="welcome-meta"><span>🎓 ${esc(course)}</span><span>📅 ${esc(year)}</span></div><button class="primary-btn" data-section="units">Continue learning <span aria-hidden="true">→</span></button></div><div class="portal-welcome-art" aria-hidden="true"><div class="art-ring"></div><div class="art-book">📚</div><span class="art-cap">🎓</span></div></div>
    <div class="profile-strip portal-profile"><div class="profile-avatar">${photo}</div><div class="profile-copy"><span>Signed-in student</span><strong>${esc(name)}</strong><small>${esc(course)} · ${esc(year)}</small></div><button class="outline-btn" data-section="profile">Manage profile</button></div>
    <div class="section-heading portal-section-heading"><div><p class="eyebrow">STUDENT OVERVIEW</p><h2>Your academic workspace</h2><p class="section-subtitle">A quick view of your profile and learning resources.</p></div></div>
    <div class="stats-grid portal-stats"><button type="button" class="stat-card portal-stat-action" data-section="units"><span class="stat-icon">📚</span><div><small>Learning resources</small><strong>${materials.length} available</strong><span class="stat-foot">Browse materials →</span></div></button><button type="button" class="stat-card portal-stat-action" data-section="combination"><span class="stat-icon">📑</span><div><small>Programme combination</small><strong>${esc(combo)}</strong><span class="stat-foot">View programme →</span></div></button><button type="button" class="stat-card portal-stat-action" data-section="year"><span class="stat-icon">🗓️</span><div><small>Academic level</small><strong>${esc(year)}</strong><span class="stat-foot">View study details →</span></div></button><button type="button" class="stat-card portal-stat-action" data-section="profile"><span class="stat-icon">👤</span><div><small>Student account</small><strong>Profile & details</strong><span class="stat-foot">Manage account →</span></div></button></div>
    <div class="two-column portal-lower"><section class="panel"><div class="panel-heading"><div><p class="eyebrow">RECENTLY ADDED</p><h3>Learning resources</h3></div><button class="text-btn" data-section="units">Open library →</button></div><div class="material-list">${materials.length?materials.slice(0,4).map(materialCard).join(''):'<div class="portal-empty"><span>📂</span><strong>No resources published yet</strong><p>When your administrator adds lecture notes or revision files, they will appear here.</p></div>'}</div></section>
    <section class="panel portal-notice-panel"><div class="panel-heading"><div><p class="eyebrow">CAMPUS INFORMATION</p><h3>Announcements</h3></div><button class="text-btn" data-show-notifications>View notices →</button></div><div class="notification-preview"><p>Loading announcements…</p></div><div class="portal-notice-foot"><span class="status-dot"></span> Updates are provided by the ScholarHub administrator.</div></section></div>`);
}

let aiConversation = [];
let activeAiConversationId = null;
async function loadAiHistory() {
  const result = await api('/api/ai/conversations');
  const list = document.getElementById('aiChatHistory');
  if (!list) return;
  list.innerHTML = (result.conversations || []).map(chat => '<button type="button" class="ai-history-item '+(chat.id===activeAiConversationId?'active':'')+'" data-ai-chat-id="'+esc(chat.id)+'">'+esc(chat.title)+'</button>').join('') || '<p class="ai-history-empty">Your saved chats will appear here.</p>';
}
async function openAiConversation(id) {
  const result = await api('/api/ai/conversations/'+encodeURIComponent(id)+'/messages');
  activeAiConversationId=id; aiConversation=[];
  const box=document.getElementById('aiChatMessages'); if(!box)return;
  box.innerHTML='';
  (result.messages||[]).forEach(message=>{aiConversation.push({role:message.role,text:message.content});addAiMessage(message.role,message.content);});
  await loadAiHistory();
}
async function renderAiTutor() {
  aiConversation=[]; activeAiConversationId=null;
  shell(titles.aiTutor, `
    <section class="ai-tutor-page">
      <div class="ai-tutor-intro"><div class="ai-tutor-mark">✦</div><div><p class="eyebrow">YOUR LEARNING COMPANION</p><h2>What are you studying today?</h2><p>Ask a question, get a clear explanation, or practise a topic step by step.</p></div></div>
      <div class="ai-history-panel"><div class="ai-history-heading"><strong>Previous chats</strong><button type="button" class="text-btn" id="aiNewChat">+ New chat</button></div><div class="ai-history-list" id="aiChatHistory"><p class="ai-history-empty">Loading saved chats…</p></div></div>
      <div class="ai-chat-messages" id="aiChatMessages" aria-live="polite"><div class="ai-message ai-from-tutor"><strong>ScholarHub AI Tutor</strong><p>Hello! I'm here to help you understand your coursework. What would you like to learn today?</p></div></div>
      <form id="aiTutorForm" class="ai-chat-form"><textarea id="aiTutorInput" name="message" rows="2" maxlength="4000" required placeholder="Ask your academic question…"></textarea><button class="primary-btn" type="submit" aria-label="Send question">Send ↑</button></form>
      <p class="ai-privacy-note">Your chats are saved to your account. AI can make mistakes; check important academic information.</p>
    </section>`);
  document.getElementById('aiNewChat')?.addEventListener('click',()=>{activeAiConversationId=null;aiConversation=[];const box=document.getElementById('aiChatMessages');if(box)box.innerHTML='<div class="ai-message ai-from-tutor"><strong>ScholarHub AI Tutor</strong><p>New study chat. What would you like to learn?</p></div>';loadAiHistory().catch(e=>showToast(e.message));});
  try{await loadAiHistory();}catch(e){showToast(e.message);}
  const box=document.getElementById('aiChatMessages'); if(box) box.scrollTop=box.scrollHeight;
}
function aiDecodeEntities(value) {
  return String(value ?? '').replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos));/gi, (match, dec, hex, named) => {
    if (dec) return String.fromCodePoint(Math.min(Number(dec), 0x10ffff));
    if (hex) return String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff));
    return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[String(named).toLowerCase()] || match;
  });
}
function aiInlineMarkdown(value) {
  let safe=esc(value);
  safe=safe.replace(/\\(?=[#*_$])/g,'');
  safe=safe.replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>');
  safe=safe.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
  safe=safe.replace(/__([^_]+)__/g,'<strong>$1</strong>');
  safe=safe.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g,'<em>$1</em>');
  safe=safe.replace(/(?<!_)_([^_\n]+)_(?!_)/g,'<em>$1</em>');
  safe=safe.replace(/\$([^$\n]+)\$/g,'<span class="ai-inline-math">$1</span>');
  return safe;
}
function renderAiMarkdown(raw) {
  const source=aiDecodeEntities(raw).replace(/\r\n?/g,'\n').replace(/\\(?=[#*_$-])/g,'');
  const lines=source.split('\n'); let html='', paragraph=[], list='';
  const flushParagraph=()=>{if(paragraph.length){html+='<p>'+paragraph.map(aiInlineMarkdown).join('<br>')+'</p>';paragraph=[];}};
  const closeList=()=>{if(list){html+=(list==='ul'?'</ul>':'</ol>');list='';}};
  for(let i=0;i<lines.length;i++){
    const line=lines[i], trimmed=line.trim();
    if(!trimmed){flushParagraph();closeList();continue;}
    if(/^---+$/.test(trimmed)){flushParagraph();closeList();html+='<hr>';continue;}
    if(trimmed.startsWith('$$')){
      flushParagraph();closeList();
      let equation=trimmed.slice(2);
      if(equation.endsWith('$$') && equation.length>2) equation=equation.slice(0,-2);
      else {while(i+1<lines.length&&!lines[i+1].includes('$$')) equation+='\n'+lines[++i];if(i+1<lines.length)equation+='\n'+lines[++i].replace('$$','');}
      html+='<div class="ai-math-block">'+esc(equation.trim())+'</div>';continue;
    }
    const heading=trimmed.match(/^(#{1,6})\s+(.+)$/);
    if(heading){flushParagraph();closeList();const level=Math.min(heading[1].length,4);html+='<h'+level+'>'+aiInlineMarkdown(heading[2])+'</h'+level+'>';continue;}
    const bullet=trimmed.match(/^[-*+]\s+(.+)$/);
    const numbered=trimmed.match(/^\d+[.)]\s+(.+)$/);
    if(bullet||numbered){flushParagraph();const type=bullet?'ul':'ol';if(list!==type){closeList();list=type;html+=type==='ul'?'<ul>':'<ol>';}html+='<li>'+aiInlineMarkdown((bullet||numbered)[1])+'</li>';continue;}
    closeList();paragraph.push(trimmed);
  }
  flushParagraph();closeList();return html;
}
function addAiMessage(role, text) {
  const box=document.getElementById('aiChatMessages'); if(!box)return;
  const item=document.createElement('article');item.className='ai-message '+(role==='model'?'ai-from-tutor':'ai-from-student');
  const heading=document.createElement('strong');heading.textContent=role==='model'?'ScholarHub AI Tutor':'You';
  const body=document.createElement('div');body.className='ai-message-content';
  if(role==='model') body.innerHTML=renderAiMarkdown(text);
  else body.textContent=text;
  item.append(heading,body);box.appendChild(item);box.scrollTop=box.scrollHeight;
}
async function sendAiMessage(raw) {
  const message=String(raw||'').trim();if(!message)return;
  const input=document.getElementById('aiTutorInput');const send=document.querySelector('#aiTutorForm button[type="submit"]');
  if(input)input.value='';if(send){send.disabled=true;send.textContent='Thinking…';}
  addAiMessage('user',message);
  const history=aiConversation.slice(-10);
  try{
    if(!activeAiConversationId){
      const created=await api('/api/ai/conversations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:message.slice(0,70)})});
      activeAiConversationId=created.conversation.id;
    }
    await api('/api/ai/conversations/'+encodeURIComponent(activeAiConversationId)+'/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'user',content:message})});
    const result=await api('/api/ai/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message,history})});
    aiConversation.push({role:'user',text:message},{role:'model',text:result.answer});
    await api('/api/ai/conversations/'+encodeURIComponent(activeAiConversationId)+'/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'model',content:result.answer})});
    addAiMessage('model',result.answer); await loadAiHistory();
  }catch(error){addAiMessage('model',error.message||'I could not answer just now. Please try again.');}
  finally{if(send){send.disabled=false;send.textContent='Send ↑';}if(input)input.focus();}
}

async function renderNotifications() {
  try {
    const result = await api('/api/notifications');
    const items = result.notifications || [];
    shell('Notifications', `<div class="section-heading"><p class="eyebrow">STUDENT UPDATES</p><h2>Notifications & announcements</h2></div><section class="panel"><div class="notification-list">${items.length ? items.map(n=>'<article class="notification"><span>📢</span><div><strong>'+esc(n.title)+'</strong><p>'+esc(n.message)+'</p><small>'+new Date(n.created_at).toLocaleString()+'</small></div></article>').join('') : '<p>No notifications yet. New announcements from your administrator will appear here.</p>'}</div></section>`); await api('/api/notifications/read-all',{method:'POST'}); const b=document.querySelector('#notificationBtn .badge'); if(b)b.style.display='none';
  } catch (error) { showToast(error.message); }
}
async function loadHomeNotifications() {
  const preview = document.querySelector('.notification-preview');
  if (!preview) return;
  try {
    const result = await api('/api/notifications');
    const items = result.notifications || [];
    preview.innerHTML = items.length ? items.slice(0,3).map(n=>'<article class="notification"><span>📢</span><div><strong>'+esc(n.title)+'</strong><p>'+esc(n.message)+'</p><small>'+new Date(n.created_at).toLocaleDateString()+'</small></div></article>').join('') : '<p>No new notices yet.</p>';
    const badge = document.querySelector('#notificationBtn .badge');
    if (badge) { badge.textContent = result.unread_count || 0; badge.style.display = result.unread_count ? 'grid' : 'none'; }
  } catch (error) { preview.innerHTML = '<p>Notifications could not be loaded.</p>'; }
}
const packageOptions = [
  {id:'daily',name:'Daily',duration:'24-hour access',price:'KSh 50',detail:'Great for a quick study session',icon:'☀️',className:'package-daily'},
  {id:'weekly',name:'Weekly',duration:'7-day access',price:'KSh 250',detail:'A full week of focused learning',icon:'🚀',className:'package-weekly'},
  {id:'monthly',name:'Monthly',duration:'30-day access',price:'KSh 700',detail:'Best for ongoing coursework',icon:'🎓',className:'package-monthly',popular:true},
  {id:'yearly',name:'Yearly',duration:'365-day access',price:'KSh 5,000',detail:'Your all-year academic companion',icon:'🏆',className:'package-yearly'}
];
function renderPackages() {
  shell(titles.packages,`<div class="section-heading"><p class="eyebrow">UNLOCK YOUR POTENTIAL</p><h2>Choose your learning pass</h2><p>Get access to premium academic materials with a package that suits your study plan.</p></div><div class="package-grid">${packageOptions.map(p=>'<button type="button" class="package-card '+p.className+'" data-package="'+p.id+'">'+(p.popular?'<span class="package-popular">MOST POPULAR</span>':'')+'<span class="package-icon">'+p.icon+'</span><strong class="package-name">'+p.name+'</strong><span class="package-duration">'+p.duration+'</span><strong class="package-price">'+p.price+'</strong><span class="package-detail">'+p.detail+'</span><span class="package-cta">Choose package →</span></button>').join('')}</div><p class="package-footnote">Select a package to continue to available payment methods. Payment processing is not connected yet.</p>`);
}
function renderPaymentMethods(packageId) {
  const p=packageOptions.find(item=>item.id===packageId);
  if(!p) return renderPackages();
  shell('Payment methods',`<div class="section-heading"><p class="eyebrow">SECURE CHECKOUT</p><h2>Choose a payment method</h2><p>You're selecting the <strong>${p.name}</strong> package.</p></div><section class="checkout-summary"><div><span>Selected package</span><strong>${p.name} · ${p.duration}</strong></div><strong class="checkout-price">${p.price}</strong></section><div class="payment-method-grid"><article class="payment-method"><span class="payment-icon">📱</span><div><strong>M-Pesa</strong><p>Pay securely using your M-Pesa mobile money account.</p></div><span class="payment-status">Coming soon</span></article><article class="payment-method"><span class="payment-icon">💳</span><div><strong>Bank card</strong><p>Visa or Mastercard payment option.</p></div><span class="payment-status">Coming soon</span></article></div><p class="payment-note">This is the payment-method selection step only. No money will be charged and your package will not activate until a payment provider is connected.</p><button type="button" class="outline-btn" data-back-packages>← Back to packages</button>`);
}
async function renderHelpCenter(){try{const d=await api('/api/support'),ts=d.threads||[],rows=ts.map(t=>'<article class="support-thread"><button class="support-thread-open" data-support-open="'+esc(t.id)+'" type="button"><strong>'+esc(t.subject)+'</strong><span class="support-status '+(t.status==='answered'?'answered':'')+'">'+(t.status==='answered'?'Admin replied':'Awaiting reply')+'</span><small>'+new Date(t.updated_at).toLocaleString()+' · '+t.messages.length+' messages</small></button></article>').join('');shell(titles.help,'<div class="section-heading"><p class="eyebrow">STUDENT SUPPORT</p><h2>Help Center</h2><p>Send a private message to the ScholarHub administrator.</p></div><section class="panel"><h3>New support request</h3><form id="supportNewForm" class="support-form"><label>Subject<input name="subject" maxlength="160" required placeholder="What do you need help with?"></label><label>Message<textarea name="message" maxlength="5000" rows="4" required placeholder="Describe where you are stuck…"></textarea></label><button class="primary-btn" type="submit">Send request</button></form></section><section class="panel support-list-panel"><h3>Your conversations ('+ts.length+')</h3>'+(rows||'<p class="support-muted">No support requests yet.</p>')+'</section>');}catch(e){shell(titles.help,'<section class="panel">'+esc(e.message)+'</section>');}}
async function renderSupportThread(id){try{const d=await api('/api/support'),t=(d.threads||[]).find(x=>x.id===id);if(!t)return renderHelpCenter();const messages=t.messages.map(m=>'<article class="support-message '+(m.sender_role==='admin'?'from-admin':'from-student')+'"><small>'+(m.sender_role==='admin'?'ScholarHub Admin':'You')+' · '+new Date(m.created_at).toLocaleString()+'</small><p>'+esc(m.message)+'</p></article>').join('');shell(titles.help,'<button class="text-btn" data-section="help">← All conversations</button><section class="panel"><h3>'+esc(t.subject)+'</h3><div class="support-conversation">'+messages+'</div><form id="supportReplyForm" data-thread-id="'+esc(t.id)+'" class="support-form"><label>Reply<textarea name="message" rows="3" maxlength="5000" required></textarea></label><button class="primary-btn" type="submit">Send reply</button></form></section>');}catch(e){showToast(e.message);}}
async function renderSection(section) {
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.section === section));
  // Render immediate feedback before any network request or database lookup.
  shell(titles[section] || 'ScholarHub', '<section class="panel navigation-loading" aria-live="polite"><span class="loading-spinner" aria-hidden="true"></span><strong>Loading your '+esc(titles[section] || 'page')+'…</strong><p>Just a moment.</p></section>');
  if (section === 'aiTutor') return renderAiTutor();
  if (section === 'home') return renderHome();
  if (section === 'help') return renderHelpCenter();
  if (section === 'profile') {
    const p=profile||{}, name=p.full_name||user?.user_metadata?.full_name||user?.email||'Student';
    const avatar=p.profile_image?'<img src="'+esc(p.profile_image)+'" alt="Profile photo">':esc(name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase());
    shell(titles.profile, `<div class="section-heading"><p class="eyebrow">YOUR ACCOUNT</p><h2>My Profile</h2></div><section class="panel"><div class="profile-strip"><div class="profile-avatar">${avatar}</div><div class="profile-copy"><strong>${esc(name)}</strong><small>Student profile</small></div></div><form id="profilePhotoForm" class="profile-photo-form"><label for="profilePhoto">Upload or change profile photo</label><input id="profilePhoto" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required><small>JPG, PNG or WebP · maximum 5 MB</small><button class="primary-btn" type="submit">Save profile photo</button></form><div class="stats-grid" style="margin-top:18px"><article class="stat-card"><div><small>User ID</small><strong style="font-size:11px;overflow-wrap:anywhere">${esc(p.id||user?.id||'Not available')}</strong></div></article><article class="stat-card"><div><small>Email</small><strong>${esc(p.email||user?.email||'—')}</strong></div></article><article class="stat-card"><div><small>Course</small><strong>${esc(p.course_name||user?.user_metadata?.course||'Not set')}</strong></div></article><article class="stat-card"><div><small>Year of study</small><strong>${esc(p.year_of_study?'Year '+p.year_of_study:(user?.user_metadata?.year_of_study||'Not set'))}</strong></div></article></div><p style="color:#718096;font-size:12px;margin-top:18px">Your unique Supabase user ID links this profile to your login account.</p></section>`);
    } else if (section === 'year') {
    shell(titles.year,`<div class="section-heading"><p class="eyebrow">ACADEMIC DETAILS</p><h2>Year of Study</h2></div><section class="panel"><h3>${esc(profile?.year_of_study?'Year '+profile.year_of_study:(user?.user_metadata?.year_of_study||'Year not set'))}</h3><p>Your current year is shown from your Supabase student profile. If it needs correcting, contact the administrator.</p></section>`);
  } else if (section === 'units') {
    let materials=[]; try { materials=await loadMaterials(); } catch(e) { showToast(e.message); }
    const paperPattern=/(past\s*paper|previous\s*(year|exam)?\s*paper|exam(ination)?\s*paper|end[-\s]*semester\s*(paper|exam)|mid[-\s]*term\s*paper|\bcat\s*[0-9]*\b)/i;
    const paperCount=materials.filter(m=>m.material_type==='papers'||(!m.material_type&&paperPattern.test(String(m.title||'')+' '+String(m.description||'')))).length,notesCount=materials.length-paperCount;
    shell(titles.units,`<div class="section-heading library-heading"><div><p class="eyebrow">ACADEMIC RESOURCE CENTRE</p><h2>Revision materials</h2><p class="section-subtitle">Choose lecture notes or past examination papers.</p></div><div class="library-total"><strong>${materials.length}</strong><span>resources</span></div></div><section class="panel library-panel"><div class="library-category-tabs" role="tablist" aria-label="Resource type"><button type="button" class="library-category-tab is-active" data-library-category="notes" role="tab" aria-selected="true"><span>📘</span><strong>Notes</strong><small>${notesCount} resources</small></button><button type="button" class="library-category-tab" data-library-category="papers" role="tab" aria-selected="false"><span>📝</span><strong>Past Papers</strong><small>${paperCount} resources</small></button></div><div class="library-toolbar"><div class="library-search-wrap"><span aria-hidden="true">⌕</span><label class="sr-only" for="unitMaterialSearch">Search resources</label><input id="unitMaterialSearch" class="units-search" type="search" placeholder="Search title, topic or unit code…" autocomplete="off"></div><label class="library-sort-label" for="unitMaterialSort">Sort</label><select id="unitMaterialSort" class="library-sort"><option value="recent">Recently added</option><option value="az">Title A–Z</option></select></div><div class="library-filter-row" role="group" aria-label="Filter access"><button type="button" class="library-filter is-active" data-library-filter="all" aria-pressed="true">All access</button><button type="button" class="library-filter" data-library-filter="free" aria-pressed="false">Free</button><button type="button" class="library-filter" data-library-filter="premium" aria-pressed="false">Premium</button></div><div class="library-results-line"><span id="unitMaterialCount">${notesCount} notes</span><span>Latest uploads appear first</span></div><div class="material-list library-list" id="unitMaterialList">${materials.length?materials.map(materialCard).join(''):'<div class="library-empty"><span>📚</span><strong>No resources published yet</strong><p>Materials uploaded by your administrator will appear here.</p></div>'}</div><div id="unitSearchEmpty" class="library-empty" hidden><span>🔎</span><strong>No matching materials</strong><p>Try another search or switch category.</p><button type="button" class="outline-btn" id="clearUnitFilters">Clear search and filters</button></div></section>`);
    activeLibraryCategory='notes';applyLibraryFilters();
  } else if (section === 'combination') {
    const courseName = profile?.course_name || user?.user_metadata?.course || 'Not set';
    const normalizedCourse = String(courseName).toLowerCase().replace(/\s+/g, ' ').trim();
    const isEducationScience = normalizedCourse.includes('bachelor of education science') || normalizedCourse === 'education science';
    if (!isEducationScience) {
      shell(titles.combination,`<div class="section-heading"><p class="eyebrow">YOUR PROGRAMME</p><h2>Course Combination</h2></div><section class="panel"><p>Combination options will be shown here according to your enrolled course.</p></section>`);
      return;
    }
    try {
      const result = await api('/api/course-combinations');
      const selected = profile?.combination_name || '';
      const cards = (result.combinations || []).map((item,index)=>'<article class="stat-card" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;border:'+(selected===item.name?'2px solid #2563eb':'1px solid var(--border, #e2e8f0)')+'"><span class="stat-icon">📘</span><div style="flex:1;min-width:100px"><small>Combination '+(index+1)+'</small><strong>'+esc(item.name)+'</strong></div><button type="button" class="'+(selected===item.name?'primary-btn':'outline-btn')+'" data-select-combination="'+esc(item.name)+'" '+(selected===item.name?'disabled':'')+'>'+(selected===item.name?'Selected':'Choose')+'</button></article>').join('');
      shell(titles.combination,`<div class="section-heading"><p class="eyebrow">YOUR PROGRAMME</p><h2>Course Combination</h2></div><section class="panel"><h3>${esc(selected || 'Choose your combination')}</h3><p>Course: ${esc(courseName)}</p><p>Select one combination. Your choice will be saved to your student profile.</p><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-top:18px">${cards || '<p>No combinations are configured yet.</p>'}</div></section>`);
    } catch (error) {
      shell(titles.combination,`<div class="section-heading"><p class="eyebrow">YOUR PROGRAMME</p><h2>Course Combination</h2></div><section class="panel"><p>${esc(error.message)}</p></section>`);
    }
  } else if (section === 'packages') {
    renderPackages();
  } else if (section === 'referrals') {
    try { const r=await api('/api/referrals'); const link=r.referral_link; shell(titles.referrals, `<div class="section-heading"><p class="eyebrow">ACADEMIC COMMUNITY</p><h2>Refer a Friend</h2><p>Invite classmates to join ScholarHub.</p></div><section class="panel"><h3>Share your referral link</h3><div style="display:flex;gap:8px;flex-wrap:wrap"><input id="refLink" readonly value="${esc(link)}" style="flex:1;min-width:180px;padding:10px"><button class="primary-btn" id="copyRef">Copy link</button><button class="outline-btn" id="shareRef">Share</button></div><p>Your code: <strong>${esc(r.referral_code)}</strong></p><div class="stats-grid"><article class="stat-card"><div><small>Invited</small><strong>${r.total_referred}</strong></div></article><article class="stat-card"><div><small>Joined</small><strong>${r.joined_count}</strong></div></article></div><p>No bonuses or rewards—academic sharing only.</p></section>`); document.getElementById('copyRef')?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(link);showToast('Referral link copied!')}catch{const el=document.getElementById('refLink');el.select();document.execCommand('copy');showToast('Referral link copied!')}}); document.getElementById('shareRef')?.addEventListener('click',async()=>{if(navigator.share){try{await navigator.share({title:'Join ScholarHub',text:'Join me on ScholarHub for academic resources.',url:link});}catch(_){}}else{try{await navigator.clipboard.writeText(link);showToast('Sharing unavailable—link copied instead.')}catch{showToast('Please copy the link above to share.')}}}); } catch(e){shell(titles.referrals,`<section class="panel"><p>${esc(e.message)}</p><button class="outline-btn" data-section="referrals">Try again</button></section>`);}
  } else if (section === 'settings') {
    shell(titles.settings,`<div class="section-heading"><p class="eyebrow">PREFERENCES</p><h2>Settings</h2></div><section class="panel settings-panel"><h3>Appearance</h3><div class="setting-row"><div><strong>Day / night mode</strong><p>Choose light or dark appearance.</p></div><button class="outline-btn" id="themeToggle" type="button">${document.body.classList.contains('dark-mode')?'Switch to day mode':'Switch to night mode'}</button></div><div class="setting-row"><div><strong>Compact layout</strong><p>Reduce spacing to fit more content on screen.</p></div><button class="outline-btn" id="compactToggle" type="button">${document.body.classList.contains('compact-mode')?'Turn off compact layout':'Turn on compact layout'}</button></div><div class="setting-row"><div><strong>Push notifications</strong><p>Get alerts for newly uploaded notes, past papers and announcements on this device.</p><small id="pushStatus">Checking browser support…</small></div><button class="outline-btn" id="pushToggle" type="button" disabled>Loading…</button></div><div class="setting-row"><div><strong>Account</strong><p>${esc(user?.email||'')}</p></div><button class="outline-btn" id="settingsLogout" type="button">Log out</button></div><p style="font-size:12px;color:#718096">Your appearance preferences are saved on this device.</p></section>`);
    document.getElementById('themeToggle')?.addEventListener('click',()=>{const dark=!document.body.classList.contains('dark-mode');localStorage.setItem(themeKey,dark?'dark':'light');applyPreferences();renderSection('settings');});
    document.getElementById('compactToggle')?.addEventListener('click',()=>{const compact=!document.body.classList.contains('compact-mode');localStorage.setItem(compactKey,compact?'yes':'no');applyPreferences();renderSection('settings');});
    document.getElementById('settingsLogout')?.addEventListener('click',logout);
    (async()=>{
      const btn=document.getElementById('pushToggle'),status=document.getElementById('pushStatus');
      if(!btn||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){status.textContent='Push is not supported in this browser.';btn.textContent='Unavailable';return;}
      try{
        const config=await api('/api/push/config');
        if(!config.enabled){status.textContent='Server push setup is pending.';btn.textContent='Not configured';return;}
        const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
        btn.disabled=false;btn.textContent=sub?'Disable on this device':'Enable on this device';status.textContent=sub?'Enabled for this device.':'Optional; permission is requested when enabled.';
        btn.addEventListener('click',async()=>{btn.disabled=true;try{
          const existing=await reg.pushManager.getSubscription();
          if(existing){await api('/api/push/subscribe',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({endpoint:existing.endpoint})});await existing.unsubscribe();showToast('Push alerts disabled on this device.');}
          else{const permission=await Notification.requestPermission();if(permission!=='granted')throw new Error('Notification permission was not granted.');const key=config.publicKey.replace(/-/g,'+').replace(/_/g,'/');const padded=key+'='.repeat((4-key.length%4)%4);const raw=Uint8Array.from(atob(padded),ch=>ch.charCodeAt(0));const fresh=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:raw});await api('/api/push/subscribe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fresh)});showToast('Push alerts enabled on this device.');}
          renderSection('settings');
        }catch(e){showToast(e.message);btn.disabled=false;}});
      }catch(e){status.textContent=e.message;btn.textContent='Unavailable';}
    })();
  }
}
function loadPreviewLibrary(src, globalName) {
  if (window[globalName]) return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const existing=document.querySelector('script[data-preview-library="'+globalName+'"]');
    if(existing){existing.addEventListener('load',resolve,{once:true});existing.addEventListener('error',reject,{once:true});return;}
    const script=document.createElement('script');script.src=src;script.async=true;script.dataset.previewLibrary=globalName;
    script.onload=resolve;script.onerror=()=>reject(new Error('The document preview tool could not be loaded. Check your internet connection and try again.'));
    document.head.appendChild(script);
  });
}
async function fetchMaterialContent(materialId) {
  let response=await fetch('/api/materials/'+encodeURIComponent(materialId)+'/content',{headers:{Authorization:'Bearer '+session.access_token}});
  if(response.status===401){await api('/api/profile');response=await fetch('/api/materials/'+encodeURIComponent(materialId)+'/content',{headers:{Authorization:'Bearer '+session.access_token}});}
  if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Could not open this material.');}
  return response.blob();
}
async function showMaterialViewer(material) {
  const existing=document.getElementById('materialViewer');existing?.remove();
  const title=esc(material.title||'Academic material');
  const mime=String(material.mime_type||'').toLowerCase();
  const fileName=String(material.file_name||'').toLowerCase();
  const extension=(fileName.split('.').pop()||'').toLowerCase();
  const isImage=mime.startsWith('image/')||['jpg','jpeg','png','webp'].includes(extension);
  const isPdf=mime==='application/pdf'||extension==='pdf';
  const isDocx=extension==='docx'||mime.includes('wordprocessingml');
  const isDoc=extension==='doc'||mime==='application/msword';
  const isPpt=['ppt','pptx'].includes(extension)||mime.includes('powerpoint')||mime.includes('presentationml');
  const officePreview=isPpt&&material.url?'https://view.officeapps.live.com/op/embed.aspx?src='+encodeURIComponent(material.url):'';
  const overlay=document.createElement('div');overlay.id='materialViewer';overlay.className='material-viewer-overlay';
  overlay.innerHTML='<section class="material-viewer" role="dialog" aria-modal="true" aria-label="Material viewer"><header class="material-viewer-header"><div><span class="eyebrow">SCHOLARHUB RESOURCE</span><h2>'+title+'</h2><small>'+(isDocx?'Word document · in-app preview':isDoc?'Word document':isPpt?'Presentation preview':'Preview your learning material')+'</small></div><button type="button" class="material-viewer-close" aria-label="Close viewer">×</button></header><div class="material-viewer-actions"><a class="primary-btn material-download-link" href="'+esc(material.download_url||'#')+'" target="_blank" rel="noopener">⬇ Download file</a><span class="material-viewer-expiry">Secure access · Your account is protected</span></div><div class="material-preview"><div class="material-preview-loading" role="status">Preparing your document preview…</div></div></section>';
  document.body.appendChild(overlay);
  let previewObjectUrl=null;const close=()=>{overlay.querySelectorAll('iframe').forEach(frame=>frame.src='about:blank');if(previewObjectUrl)URL.revokeObjectURL(previewObjectUrl);overlay.remove();};
  const downloadLink=overlay.querySelector('.material-download-link');
  downloadLink?.addEventListener('click',async event=>{
    event.preventDefault();
    const originalLabel=downloadLink.textContent;
    downloadLink.textContent='Preparing branded download…';
    downloadLink.setAttribute('aria-disabled','true');
    try{
      let response=await fetch('/api/materials/'+encodeURIComponent(material.id)+'/download',{headers:{Authorization:'Bearer '+session.access_token}});
      if(response.status===401){await api('/api/profile');response=await fetch('/api/materials/'+encodeURIComponent(material.id)+'/download',{headers:{Authorization:'Bearer '+session.access_token}});}
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Could not prepare this download.');}
      const blob=await response.blob();
      const objectUrl=URL.createObjectURL(blob);
      const anchor=document.createElement('a');anchor.href=objectUrl;anchor.download=material.file_name||'ScholarHub-resource';document.body.appendChild(anchor);anchor.click();anchor.remove();
      setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
    }catch(error){alert(error.message||'Download failed.');}
    finally{downloadLink.textContent=originalLabel;downloadLink.removeAttribute('aria-disabled');}
  });
  overlay.querySelector('.material-viewer-close')?.addEventListener('click',close);
  overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
  const escViewer=e=>{if(e.key==='Escape'&&document.getElementById('materialViewer')){close();document.removeEventListener('keydown',escViewer);}};
  document.addEventListener('keydown',escViewer);
  const preview=overlay.querySelector('.material-preview');
  const showError=message=>{preview.innerHTML='<div class="material-preview-fallback"><span>📄</span><strong>We could not display this document.</strong><p>'+esc(message)+'</p><p>Use the Download file button above to open it on your device.</p></div>';};
  try{
    if(isDocx){
      const blob=await fetchMaterialContent(material.id);
      const arrayBuffer=await blob.arrayBuffer();
      await loadPreviewLibrary('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js','mammoth');
      await loadPreviewLibrary('https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.2.6/purify.min.js','DOMPurify');
      const result=await window.mammoth.convertToHtml({arrayBuffer});
      preview.innerHTML='<article class="docx-preview-content"></article>';
      preview.querySelector('.docx-preview-content').innerHTML=window.DOMPurify.sanitize(result.value,{USE_PROFILES:{html:true}});
      if(!result.value.trim())showError('This Word file contains no readable text.');
    }else if(isImage||isPdf){
      const blob=await fetchMaterialContent(material.id);const objectUrl=URL.createObjectURL(blob);previewObjectUrl=objectUrl;
      if(isImage){preview.innerHTML='<img class="material-image-preview" alt="'+title+'" src="'+objectUrl+'">';}
      else{preview.innerHTML='<iframe title="PDF document preview" src="'+objectUrl+'#toolbar=1&view=FitH" allow="fullscreen"></iframe>';}
    }else if(officePreview){
      preview.innerHTML='<iframe title="Presentation preview" src="'+esc(officePreview)+'" allow="fullscreen"></iframe>';
    }else if(isDoc){
      showError('This older .doc format cannot be displayed in the browser yet. Download it to view it with a document app.');
    }else{
      const blob=await fetchMaterialContent(material.id);
      if(extension==='txt'){const text=await blob.text();preview.innerHTML='<pre class="text-material-preview"></pre>';preview.querySelector('pre').textContent=text;}
      else showError('This file type does not have an in-app viewer yet.');
    }
  }catch(error){showError(error.message||'Please check your connection and try again.');}
}

async function logout() {
  try { await fetch('/api/auth/logout',{method:'POST'}); } catch {}
  localStorage.removeItem(sessionKey); localStorage.removeItem(userKey); window.location.replace('/login');
}
async function init() {
  try {
    const result=await api('/api/profile');
    profile=result.profile||{};
    if(result.user) { const merged={...(user||{}),...result.user}; localStorage.setItem(userKey,JSON.stringify(merged)); }
    const name=profile.full_name||user?.user_metadata?.full_name||user?.email||'Student';
    const avatar=document.getElementById('userAvatar'); if(avatar) { if(profile?.profile_image){avatar.innerHTML='<img src="'+esc(profile.profile_image)+'" alt="Profile photo" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';}else avatar.textContent=name.split(/\s+/).slice(0,2).map(x=>x[0]||'').join('').toUpperCase(); }
    const nameEl=document.querySelector('.profile-copy strong'); if(nameEl) nameEl.textContent=name;
  } catch(e) { showToast(e.message); }
  await renderHome();
  await loadHomeNotifications();
}
document.addEventListener('click', event => {
  const target = event.target.closest('[data-section]');
  if (target) { event.preventDefault(); renderSection(target.dataset.section); return; }
  if (event.target.closest('[data-show-notifications]')) { renderNotifications(); return; }
  const packageButton = event.target.closest('[data-package]');
  if (packageButton) { renderPaymentMethods(packageButton.dataset.package); return; }
  if (event.target.closest('[data-back-packages]')) renderPackages();
});
appRoot.addEventListener('submit', async event => {
 if(event.target.id!=='profilePhotoForm') return; event.preventDefault(); const file=document.getElementById('profilePhoto')?.files?.[0]; if(!file) return showToast('Choose a photo first.'); if(file.size>5*1024*1024) return showToast('Photo must be 5 MB or smaller.'); const button=event.target.querySelector('button[type="submit"]'); if(button){button.disabled=true;button.textContent='Uploading…';} try { const form=new FormData();form.append('photo',file);const result=await api('/api/profile/photo',{method:'POST',body:form});profile={...(profile||{}),profile_image:result.profile_image};showToast(result.message||'Profile photo updated.');await renderSection('profile');}catch(error){showToast(error.message);if(button){button.disabled=false;button.textContent='Save profile photo';}}
});
appRoot.addEventListener('submit',async event=>{const form=event.target;if(form.id!=='supportNewForm'&&form.id!=='supportReplyForm')return;event.preventDefault();const btn=form.querySelector('button[type="submit"]');if(btn){btn.disabled=true;btn.textContent='Sending…';}try{const isNew=form.id==='supportNewForm',payload=isNew?{subject:form.elements.subject.value,message:form.elements.message.value}:{message:form.elements.message.value},result=await api(isNew?'/api/support':'/api/support/'+encodeURIComponent(form.dataset.threadId)+'/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});showToast(result.message);await renderSupportThread(isNew?result.thread_id:form.dataset.threadId);}catch(e){showToast(e.message);if(btn)btn.disabled=false;}});appRoot.addEventListener('click',event=>{const b=event.target.closest('[data-support-open]');if(b)renderSupportThread(b.dataset.supportOpen);});
let activeLibraryFilter='all';
let activeLibraryCategory='notes';
function applyLibraryFilters(){
 const query=(document.getElementById('unitMaterialSearch')?.value||'').trim().toLowerCase();
 const sort=document.getElementById('unitMaterialSort')?.value||'recent';
 const list=document.getElementById('unitMaterialList');if(!list)return;
 const cards=[...list.querySelectorAll('[data-material-search]')];
 if(sort==='az')cards.sort((a,b)=>(a.dataset.materialTitle||'').localeCompare(b.dataset.materialTitle||''));
 else cards.sort((a,b)=>(b.dataset.materialDate||'').localeCompare(a.dataset.materialDate||''));
 cards.forEach(card=>list.appendChild(card));let shown=0;
 cards.forEach(card=>{const match=(card.dataset.materialSearch||'').includes(query)&&(card.dataset.materialCategory===activeLibraryCategory)&&(activeLibraryFilter==='all'||card.dataset.materialKind===activeLibraryFilter);card.hidden=!match;if(match)shown++;});
 const count=document.getElementById('unitMaterialCount');if(count)count.textContent=shown+' '+(shown===1?'resource':'resources');
 const empty=document.getElementById('unitSearchEmpty');if(empty)empty.hidden=shown!==0;
 document.querySelectorAll('[data-library-filter]').forEach(btn=>{const active=btn.dataset.libraryFilter===activeLibraryFilter;btn.classList.toggle('is-active',active);btn.setAttribute('aria-pressed',String(active));});document.querySelectorAll('[data-library-category]').forEach(btn=>{const active=btn.dataset.libraryCategory===activeLibraryCategory;btn.classList.toggle('is-active',active);btn.setAttribute('aria-selected',String(active));});
}
appRoot.addEventListener('input',event=>{if(event.target.id==='unitMaterialSearch')applyLibraryFilters();});
appRoot.addEventListener('change',event=>{if(event.target.id==='unitMaterialSort')applyLibraryFilters();});
appRoot.addEventListener('click',event=>{const category=event.target.closest('[data-library-category]');if(category){activeLibraryCategory=category.dataset.libraryCategory||'notes';applyLibraryFilters();return;}const filter=event.target.closest('[data-library-filter]');if(filter){activeLibraryFilter=filter.dataset.libraryFilter||'all';applyLibraryFilters();return;}if(event.target.closest('#clearUnitFilters')){activeLibraryFilter='all';const input=document.getElementById('unitMaterialSearch');if(input)input.value='';const sort=document.getElementById('unitMaterialSort');if(sort)sort.value='recent';applyLibraryFilters();}});
appRoot.addEventListener('click', async event => {
  const choice = event.target.closest('[data-select-combination]');
  if (choice) {
    const combinationName = choice.dataset.selectCombination;
    choice.disabled = true;
    const previousLabel = choice.textContent;
    choice.textContent = 'Saving…';
    try {
      const result = await api('/api/course-combinations/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ combination_name: combinationName })
      });
      profile = { ...(profile || {}), ...result.profile };
      showToast(result.message || 'Combination saved.');
      await renderSection('combination');
    } catch (error) {
      choice.disabled = false;
      choice.textContent = previousLabel;
      showToast(error.message);
    }
    return;
  }
  const downloadButton = event.target.closest('[data-download-material]');
  if (downloadButton) {
    downloadButton.disabled = true;
    downloadButton.setAttribute('aria-label', 'Preparing download');
    try {
      const response = await fetch('/api/materials/' + encodeURIComponent(downloadButton.dataset.downloadMaterial) + '/download', {
        headers: { Authorization: 'Bearer ' + session.access_token }
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'Could not prepare this download.');
      }
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename\\*=UTF-8''([^;]+)/i);
      const filename = match ? decodeURIComponent(match[1]) : 'ScholarHub-resource';
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = filename;
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (error) {
      showToast(error.message || 'Download failed.');
    } finally {
      downloadButton.disabled = false;
      downloadButton.setAttribute('aria-label', 'Download resource');
    }
    return;
  }
  const openButton = event.target.closest('[data-open-material]');
  if (!openButton) return;
  // Open the secure, short-lived resource link in a new browser tab.
  // Open the tab synchronously so mobile browsers do not block it as a popup.
  const browserTab = window.open('about:blank', '_blank');
  openButton.disabled = true;
  const oldLabel = openButton.textContent;
  openButton.textContent = 'Opening…';
  try {
    const result = await api('/api/materials/' + encodeURIComponent(openButton.dataset.openMaterial) + '/open');
    if (!result.url) throw new Error('A browser link could not be created for this resource.');
    if (browserTab) {
      browserTab.location.replace(result.url);
    } else {
      showToast('Your browser blocked the new tab. Allow pop-ups for ScholarHub, then try again.');
    }
  } catch (error) {
    if (browserTab && !browserTab.closed) browserTab.close();
    showToast(error.message || 'We could not open this material. Please try again.');
  } finally {
    openButton.disabled = false;
    openButton.textContent = oldLabel;
  }
});
document.getElementById('notificationBtn')?.addEventListener('click',()=>renderNotifications());
document.getElementById('aiTutorBtn')?.addEventListener('click',()=>renderSection('aiTutor'));
appRoot.addEventListener('submit',event=>{if(event.target.id!=='aiTutorForm')return;event.preventDefault();sendAiMessage(event.target.elements.message.value);});
appRoot.addEventListener('click',event=>{const item=event.target.closest('[data-ai-chat-id]');if(item)openAiConversation(item.dataset.aiChatId).catch(e=>showToast(e.message));});
document.getElementById('menuBtn')?.addEventListener('click',()=>sidebar?.classList.toggle('open'));
document.getElementById('logoutBtn')?.addEventListener('click',logout);
init();

/* Installable ScholarHub PWA */
let deferredInstallPrompt = null;
const installButton = document.getElementById('installAppBtn');
function setInstallButtonLabel(label){ if(installButton){const span=installButton.querySelector('span');if(span)span.textContent=label;} }
function showInstallHelp(){
  showToast(/iphone|ipad|ipod/i.test(navigator.userAgent) ? 'On iPhone: tap Share, then Add to Home Screen.' : 'Open your browser menu and choose Install app or Add to Home screen.');
}
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();deferredInstallPrompt=event;
  setInstallButtonLabel('Install ScholarHub');
});
window.addEventListener('appinstalled',()=>{
  deferredInstallPrompt=null;setInstallButtonLabel('ScholarHub installed');showToast('ScholarHub installed successfully.');
});
installButton?.addEventListener('click',async()=>{
  if(deferredInstallPrompt){
    deferredInstallPrompt.prompt();
    const choice=await deferredInstallPrompt.userChoice;
    if(choice?.outcome==='accepted')showToast('Installing ScholarHub…');
    deferredInstallPrompt=null;
  }else if(window.matchMedia('(display-mode: standalone)').matches){
    showToast('ScholarHub is already installed.');
  }else showInstallHelp();
});
if('serviceWorker' in navigator && location.protocol==='https:'){
  window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
}
