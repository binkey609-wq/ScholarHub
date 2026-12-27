require('dotenv').config();
const express = require('express');
const path = require('path');
const multer = require('multer');
const { createClient } = require('@supabase/supabase-js');
const webpush = require('web-push');
const fs = require('fs');
const { PDFDocument, degrees, rgb } = require('pdf-lib');
const sharp = require('sharp');
const WATERMARK_PATH = path.join(__dirname, 'public', 'assets', 'file_00000000b7d89208ad24ca46e3a5c090 (1).png');
const pushConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
if (pushConfigured) webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
async function sendPushToAll(client, payload) {
  if (!pushConfigured) return { sent: 0, skipped: true };
  const { data: subs, error } = await client.from('push_subscriptions').select('id,endpoint,p256dh,auth');
  if (error) { console.error('Push subscription lookup failed:', error.message); return { sent: 0 }; }
  let sent = 0;
  for (const sub of subs || []) {
    try { await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload)); sent++; }
    catch (err) { if (err.statusCode === 404 || err.statusCode === 410) await client.from('push_subscriptions').delete().eq('id', sub.id); else console.warn('Push delivery failed:', err.statusCode || err.message); }
  }
  return { sent };
}

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_EMAIL = 'ebeitimothy19@gmail.com';
const AVAILABLE_COURSES = ['Bachelor of Education Science','Bachelor of Education Arts','Bachelor of Computer Science','Bachelor of Arts in Literature','Bachelor of Arts','Bachelor of Commerce','Bachelor of Science','Bachelor of Business Information Technology','Diploma in Information Technology'];
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => { const ok = /^image\/(jpeg|png|webp)$/.test(file.mimetype); cb(ok ? null : new Error('Profile photos must be JPG, PNG or WebP.'), ok); } });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(pdf|doc|docx|ppt|pptx|txt|jpg|jpeg|png)$/i.test(file.originalname || '');
    cb(allowed ? null : new Error('Allowed files: PDF, Word, PowerPoint, TXT, JPG and PNG.'), allowed);
  }
});
app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

function requireSupabase(_req, res, next) {
  if (!supabase) return res.status(503).json({ error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Render.' });
  next();
}
async function authenticate(req, res, next) {
  if (!supabase) return res.status(503).json({ error: 'Supabase is not configured.' });
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Please log in first.' });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: 'Your session is invalid or expired. Please log in again.' });
  req.user = data.user;
  req.userSupabase = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: 'Bearer ' + token } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  next();
}
function requireAdmin(req, res, next) {
  if (String(req.user.email || '').toLowerCase() !== ADMIN_EMAIL) return res.status(403).json({ error: 'Administrator access is restricted to the authorized account.' });
  next();
}

app.get('/', (_req, res) => res.redirect('/login'));
app.get('/login', (_req, res) => res.sendFile(path.join(__dirname, 'views', 'login.html')));
app.get('/signup', (_req, res) => res.sendFile(path.join(__dirname, 'views', 'signup.html')));
app.get('/dashboard', (_req, res) => res.sendFile(path.join(__dirname, 'views', 'index.html')));
app.get('/admin', (_req, res) => res.sendFile(path.join(__dirname, 'views', 'admin-dashboard.html')));
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'ScholarHub' }));

// Persisted ScholarHub AI Tutor conversations. RLS ensures each student sees only their own records.
app.get('/api/ai/conversations', authenticate, async (req, res) => {
  const { data, error } = await req.userSupabase.from('ai_conversations').select('id,title,created_at,updated_at').eq('user_id', req.user.id).order('updated_at', { ascending: false }).limit(50);
  if (error) return res.status(500).json({ error: 'Could not load chat history. Run the AI chat history migration in Supabase.' });
  res.json({ conversations: data || [] });
});
app.post('/api/ai/conversations', authenticate, async (req, res) => {
  const title = String(req.body?.title || 'New study chat').trim().slice(0, 120) || 'New study chat';
  const { data, error } = await req.userSupabase.from('ai_conversations').insert({ user_id: req.user.id, title }).select('id,title,created_at,updated_at').single();
  if (error) return res.status(500).json({ error: 'Could not create a saved chat. Run the AI chat history migration in Supabase.' });
  res.status(201).json({ conversation: data });
});
app.get('/api/ai/conversations/:id/messages', authenticate, async (req, res) => {
  const { data: conversation, error: conversationError } = await req.userSupabase.from('ai_conversations').select('id').eq('id', req.params.id).eq('user_id', req.user.id).maybeSingle();
  if (conversationError || !conversation) return res.status(404).json({ error: 'Chat not found.' });
  const { data, error } = await req.userSupabase.from('ai_messages').select('id,role,content,created_at').eq('conversation_id', req.params.id).order('created_at', { ascending: true });
  if (error) return res.status(500).json({ error: 'Could not load this chat.' });
  res.json({ messages: data || [] });
});
app.post('/api/ai/conversations/:id/messages', authenticate, async (req, res) => {
  const role = req.body?.role === 'model' ? 'model' : 'user';
  const content = String(req.body?.content || '').trim();
  if (!content || content.length > 12000) return res.status(400).json({ error: 'Message is empty or too long.' });
  const { data: conversation, error: conversationError } = await req.userSupabase.from('ai_conversations').select('id').eq('id', req.params.id).eq('user_id', req.user.id).maybeSingle();
  if (conversationError || !conversation) return res.status(404).json({ error: 'Chat not found.' });
  const { data, error } = await req.userSupabase.from('ai_messages').insert({ conversation_id: conversation.id, user_id: req.user.id, role, content }).select('id,role,content,created_at').single();
  if (error) return res.status(500).json({ error: 'Could not save this message.' });
  await req.userSupabase.from('ai_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversation.id);
  res.status(201).json({ message: data });
});

// ScholarHub AI Tutor — Gemini key stays on the server and is never sent to browsers.
const aiRequestTimes = new Map();
app.post('/api/ai/chat', authenticate, async (req, res) => {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return res.status(503).json({ error: 'The AI Tutor is not connected yet. The administrator needs to add GEMINI_API_KEY in Render.' });
  const message = String(req.body?.message || '').trim();
  if (!message || message.length > 4000) return res.status(400).json({ error: 'Enter a question up to 4,000 characters.' });
  const now = Date.now();
  const recent = (aiRequestTimes.get(req.user.id) || []).filter(time => now - time < 10 * 60 * 1000);
  if (recent.length >= 12) return res.status(429).json({ error: 'You have reached the short-term AI limit. Please wait a few minutes and try again.' });
  recent.push(now); aiRequestTimes.set(req.user.id, recent);
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-10) : [];
  const contents = history.map(item => ({
    role: item?.role === 'model' ? 'model' : 'user',
    parts: [{ text: String(item?.text || '').slice(0, 4000) }]
  })).filter(item => item.parts[0].text);
  contents.push({ role: 'user', parts: [{ text: message }] });
  const systemText = 'You are ScholarHub AI Tutor, a friendly and accurate academic learning assistant for tertiary students. Explain concepts clearly and step by step. For calculations, show the method, formulas, substitutions and final answer. Help with Mathematics, Physics, Chemistry, Biology, Education and other academic subjects. Encourage understanding rather than merely giving answers. If a question is ambiguous, ask a concise clarifying question. Never invent references, facts or exam-board requirements; say when uncertain. Use readable headings and numbered steps where helpful. Keep answers focused and suitable for students. Do not request passwords, account credentials or sensitive personal information.';
  try {
    const model = String(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    const requestBody = JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents: contents.slice(-7),
      generationConfig: { temperature: 0.45, maxOutputTokens: 900 }
    });
    async function requestGemini(modelName) {
      try {
        const result = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelName) + ':generateContent?key=' + encodeURIComponent(apiKey), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
          signal: AbortSignal.timeout(12000)
        });
        return { response: result, timedOut: false };
      } catch (error) {
        if (error.name === 'AbortError' || error.name === 'TimeoutError') return { response: null, timedOut: true };
        throw error;
      }
    }
    // Use the faster, lower-cost Flash-Lite model first. If it is overloaded
    // or times out, make one bounded attempt with the full Flash model.
    let result = await requestGemini(model);
    let usedModel = model;
    if ((result.timedOut || result.response?.status === 503 || result.response?.status === 502 || result.response?.status === 504) && model !== 'gemini-3.8-flash') {
      console.warn('ScholarHub AI primary model unavailable; trying gemini-3.8-flash fallback.');
      result = await requestGemini('gemini-3.8-flash');
      usedModel = 'gemini-3.8-flash';
    }
    if (result.timedOut || !result.response) {
      console.error('ScholarHub AI provider timed out for primary/fallback model.');
      return res.status(504).json({ error: 'Google AI is taking too long to respond. Please try again in a minute.' });
    }
    const response = result.response;
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      console.error('ScholarHub AI provider error:', response.status, payload?.error?.message || 'Unknown provider error');
      if (response.status === 429) return res.status(429).json({ error: 'The AI service is busy or its current free quota has been reached. Please try again later.' });
      if (response.status === 401 || response.status === 403) return res.status(502).json({ error: 'Google rejected the AI API key or this API is not enabled for the key. Check that GEMINI_API_KEY in Render is the complete, active Google AI Studio key and that it has no website/referrer restriction.' });
      if (response.status === 400) return res.status(502).json({ error: 'Google rejected the AI request. Check the AI model setting and request configuration in Render.' });
      if (response.status === 404) return res.status(502).json({ error: 'The configured Gemini model was not found. Remove GEMINI_MODEL from Render to use the supported default gemini-3.5-flash-lite.' });
      return res.status(502).json({ error: 'Google AI is temporarily unavailable (HTTP ' + response.status + '). Please try again shortly.' });
    }
    const answer = (payload.candidates?.[0]?.content?.parts || []).map(part => part.text || '').join('').trim();
    if (!answer) return res.status(502).json({ error: 'The AI service returned an empty answer. Please try again.' });
    return res.json({ answer, model: usedModel });
  } catch (error) {
    console.error('ScholarHub AI request failed:', error.name || error.message);
    return res.status(504).json({ error: 'The AI Tutor took too long to respond. Please try again.' });
  }
});


app.post('/api/auth/signup', requireSupabase, async (req, res) => {
  const { fullName, email, password, yearOfStudy, course, referralCode } = req.body || {};
  if (!fullName || !email || !password || !yearOfStudy || !course) return res.status(400).json({ error: 'Please complete all required fields.' });
  if (String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  const selectedCourseName = AVAILABLE_COURSES.find(name => name.toLowerCase() === String(course).trim().toLowerCase());
  if (!selectedCourseName) return res.status(400).json({ error: 'Choose a valid course from the course list.' });
  const normalizedEmail = String(email).trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail, password: String(password),
    options: { emailRedirectTo: String(process.env.APP_URL || 'https://scholarhub-kofc.onrender.com').replace(/\/$/, '') + '/login', data: { full_name: String(fullName).trim(), year_of_study: String(yearOfStudy), course: selectedCourseName, referral_code: String(referralCode || '').trim().toUpperCase() } }
  });
  if (error) return res.status(400).json({ error: error.message });
  if (!data.session) return res.status(200).json({ message: 'Account created. Check your email to confirm your account, then log in.' });
  if (referralCode && data.user?.id) { const code=String(referralCode).trim().toUpperCase(); const { data: referrer }=await supabase.from('profiles').select('id').eq('referral_code',code).maybeSingle(); if(referrer && referrer.id!==data.user.id) await supabase.from('referrals').insert({referrer_id:referrer.id,referred_user_id:data.user.id}); }
  return res.status(201).json({ message: 'Account created successfully.', session: data.session, user: data.user });
});
app.post('/api/auth/verify-email', requireSupabase, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const token = String(req.body?.token || '').trim().replace(/\\s+/g, '');
  if (!email || !/^\\d{6}$/.test(token)) return res.status(400).json({ error: 'Enter the six-digit code sent to your email.' });
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.session || !data.user) return res.status(400).json({ error: error?.message || 'The code could not be verified. Request a new code and try again.' });
  const referralCode = String(data.user.user_metadata?.referral_code || '').trim().toUpperCase();
  if (referralCode) {
    const { data: referrer } = await supabase.from('profiles').select('id').eq('referral_code', referralCode).maybeSingle();
    if (referrer && referrer.id !== data.user.id) {
      const { error: referralError } = await supabase.from('referrals').insert({ referrer_id: referrer.id, referred_user_id: data.user.id });
      if (referralError) console.warn('Referral recording failed:', referralError.message);
    }
  }
  return res.json({ message: 'Email verified. Your account is ready.', session: data.session, user: data.user });
});
app.post('/api/auth/resend-confirmation', requireSupabase, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'Enter your email address first.' });
  const { error } = await supabase.auth.resend({ type: 'signup', email });
  if (error) return res.status(400).json({ error: error.message });
  return res.json({ message: 'A new verification code has been sent. Check your inbox and spam folder.' });
});
app.post('/api/auth/login', requireSupabase, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Enter your email and password.' });
  const { data, error } = await supabase.auth.signInWithPassword({ email: String(email).trim().toLowerCase(), password: String(password) });
  if (error) { console.error('ScholarHub login failed:', error.message, error.code); return res.status(401).json({ error: error.message, code: error.code || null }); }
  return res.json({ message: 'Logged in successfully.', session: data.session, user: data.user });
});
app.post('/api/auth/logout', (_req, res) => res.json({ message: 'Logged out.' }));
app.post('/api/auth/refresh', requireSupabase, async (req, res) => {
  const refreshToken = String(req.body?.refresh_token || '');
  if (!refreshToken) return res.status(400).json({ error: 'Refresh token is required.' });
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  if (error || !data.session) return res.status(401).json({ error: 'Your saved session has expired. Please log in again.' });
  return res.json({ session: data.session, user: data.user });
});

app.post('/api/profile/photo', authenticate, avatarUpload.single('photo'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a JPG, PNG or WebP photo.' });
  const ext = ({ 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp' })[req.file.mimetype];
  if (!ext) return res.status(400).json({ error: 'Unsupported photo format.' });
  const objectPath = req.user.id + '/avatar.' + ext;
  const { error: uploadError } = await req.userSupabase.storage.from('profile-photos').upload(objectPath, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
  if (uploadError) { console.error('ScholarHub profile photo upload failed:', uploadError.message); return res.status(500).json({ error: 'Profile photo upload failed: ' + uploadError.message }); }
  const { data: publicData } = supabase.storage.from('profile-photos').getPublicUrl(objectPath);
  const photoUrl = publicData.publicUrl + '?v=' + Date.now();
  const { error: profileError } = await req.userSupabase.from('profiles').update({ profile_image: photoUrl, updated_at: new Date().toISOString() }).eq('id', req.user.id);
  if (profileError) return res.status(500).json({ error: 'Photo uploaded, but profile could not be updated.' });
  return res.json({ message: 'Profile photo updated.', profile_image: photoUrl });
});

app.get('/api/profile', authenticate, async (req, res) => {
  const { data, error } = await req.userSupabase.from('profiles')
    .select('id,full_name,email,phone,profile_image,course_id,course_name,year_of_study,combination_id,role,created_at,combination:combinations(name)')
    .eq('id', req.user.id).maybeSingle();
  if (error) return res.status(500).json({ error: 'Could not load profile. Make sure supabase/schema.sql has been run.' });
  const profile = data ? { ...data, combination_name: data.combination?.name || null } : null;
  return res.json({ profile, user: { id: req.user.id, email: req.user.email } });
});

const EDUCATION_SCIENCE_COURSE = 'Bachelor of Education Science';
const EDUCATION_SCIENCE_COMBINATIONS = ['Math/Chem', 'Math/Physics', 'Math/Bio', 'Bio/Chem', 'Chem/Physics'];
async function getEducationScienceCourseId(client) {
  const { data, error } = await client.from('courses').select('id').eq('name', EDUCATION_SCIENCE_COURSE).maybeSingle();
  if (error) throw error;
  return data?.id || null;
}
app.get('/api/course-combinations', authenticate, async (req, res) => {
  const { data: profile, error: profileError } = await req.userSupabase.from('profiles')
    .select('course_name,role').eq('id', req.user.id).maybeSingle();
  if (profileError) return res.status(500).json({ error: 'Could not verify your course.' });
  const course = String(profile?.course_name || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!(course.includes('bachelor of education science') || course === 'education science')) {
    return res.json({ combinations: [] });
  }
  try {
    const courseId = await getEducationScienceCourseId(req.userSupabase);
    if (!courseId) return res.status(503).json({ error: 'Course combinations are not set up yet. Run the course-combinations migration in Supabase.' });
    const { data, error } = await req.userSupabase.from('combinations').select('id,name')
      .eq('course_id', courseId).order('name');
    if (error) return res.status(500).json({ error: 'Could not load course combinations.' });
    return res.json({ combinations: (data || []).filter(item => EDUCATION_SCIENCE_COMBINATIONS.includes(item.name)) });
  } catch (_error) {
    return res.status(500).json({ error: 'Could not load course combinations.' });
  }
});
app.post('/api/course-combinations/select', authenticate, async (req, res) => {
  const combinationName = String(req.body?.combination_name || '').trim();
  if (!EDUCATION_SCIENCE_COMBINATIONS.includes(combinationName)) {
    return res.status(400).json({ error: 'Choose one of the listed Bachelor of Education Science combinations.' });
  }
  const { data: profile, error: profileError } = await req.userSupabase.from('profiles')
    .select('course_name,role').eq('id', req.user.id).maybeSingle();
  if (profileError || !profile) return res.status(404).json({ error: 'Student profile not found.' });
  const course = String(profile.course_name || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (!(course.includes('bachelor of education science') || course === 'education science')) {
    return res.status(403).json({ error: 'These combinations are only available to Bachelor of Education Science students.' });
  }
  try {
    const courseId = await getEducationScienceCourseId(req.userSupabase);
    if (!courseId) return res.status(503).json({ error: 'Course combinations are not set up yet. Run the course-combinations migration in Supabase.' });
    const { data: combination, error: combinationError } = await req.userSupabase.from('combinations')
      .select('id,name').eq('course_id', courseId).eq('name', combinationName).maybeSingle();
    if (combinationError) return res.status(500).json({ error: 'Could not verify that combination.' });
    if (!combination) return res.status(400).json({ error: 'That combination is not available.' });
    const { data: updated, error: updateError } = await req.userSupabase.from('profiles')
      .update({ combination_id: combination.id, updated_at: new Date().toISOString() })
      .eq('id', req.user.id).select('id,combination_id').single();
    if (updateError) return res.status(500).json({ error: 'Could not save your combination. Please try again.' });
    return res.json({ message: 'Your course combination has been saved.', profile: { ...updated, combination_name: combination.name } });
  } catch (_error) {
    return res.status(500).json({ error: 'Could not save your course combination.' });
  }
});
app.get('/api/materials', authenticate, async (req, res) => {
  const isAdmin = String(req.user.email || '').toLowerCase() === ADMIN_EMAIL;
  let query = req.userSupabase.from('materials').select('id,title,description,unit_id,file_path,is_paid,material_type,course_id,created_at,course:courses(name)').order('created_at', { ascending: false }).limit(200);
  if (!isAdmin) {
    const { data: studentProfile, error: profileError } = await req.userSupabase.from('profiles').select('course_id').eq('id', req.user.id).maybeSingle();
    if (profileError) return res.status(500).json({ error: 'Could not verify your registered course.' });
    if (!studentProfile?.course_id) return res.status(403).json({ error: 'Your course is not linked to your account. Contact the administrator.' });
    query = query.eq('course_id', studentProfile.course_id);
  }
  const { data, error } = await query;
  if (error) return res.status(500).json({ error: 'Could not load materials. Run the course access migration in Supabase.' });
  return res.json({ materials: data || [] });
});
app.get('/api/materials/:id/open', authenticate, async (req, res) => {
  const { data: material, error } = await req.userSupabase
    .from('materials')
    .select('id,title,file_path,is_paid,course_id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error) return res.status(500).json({ error: 'Could not find this material. Please try again.' });
  if (!material) return res.status(404).json({ error: 'This material is no longer available.' });
  if (String(req.user.email || '').toLowerCase() !== ADMIN_EMAIL) {
    const { data: studentProfile, error: profileError } = await req.userSupabase.from('profiles').select('course_id').eq('id', req.user.id).maybeSingle();
    if (profileError || !studentProfile?.course_id || material.course_id !== studentProfile.course_id) return res.status(403).json({ error: 'This resource belongs to a different course and is not available to your account.' });
  }

  if (material.is_paid) {
    const { data: subscription, error: subscriptionError } = await req.userSupabase
      .from('subscriptions')
      .select('id')
      .eq('user_id', req.user.id)
      .eq('status', 'active')
      .gt('expiry_date', new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (subscriptionError) return res.status(500).json({ error: 'Could not verify your subscription. Please try again later.' });
    if (!subscription) return res.status(403).json({ error: 'This is premium material. Please activate a package to open it.' });
  }

  const rawName = String(material.file_path || '').split('/').pop() || 'academic-material';
  const extension = rawName.includes('.') ? rawName.split('.').pop().toLowerCase() : '';
  const mimeTypes = { pdf:'application/pdf', doc:'application/msword', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ppt:'application/vnd.ms-powerpoint', pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt:'text/plain', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png' };
  const fileName = String(material.title || 'academic-material').replace(/[\\/:*?"<>|]+/g, '-').trim() + (extension ? '.' + extension : '');
  const { data: preview, error: previewError } = await req.userSupabase.storage.from('materials').createSignedUrl(material.file_path, 300);
  if (previewError || !preview?.signedUrl) return res.status(500).json({ error: 'We could not prepare this file. Please try again, or contact the administrator if it keeps failing.' });
  // Downloads must use the authenticated watermark endpoint, never a direct Supabase storage URL.
  return res.json({ url: preview.signedUrl, download_url: '/api/materials/' + encodeURIComponent(material.id) + '/download', title: material.title, file_name: fileName, mime_type: mimeTypes[extension] || 'application/octet-stream' });
});

// Stream a material through the authenticated app so mobile browsers can preview it without exposing public storage.
// Prepare branded copies for download. The stored original is never modified.
app.get('/api/materials/:id/download', authenticate, async (req, res) => {
  const { data: material, error } = await req.userSupabase.from('materials')
    .select('id,title,file_path,is_paid,course_id').eq('id', req.params.id).maybeSingle();
  if (error) return res.status(500).json({ error: 'Could not find this material.' });
  if (!material) return res.status(404).json({ error: 'This material is no longer available.' });
  if (String(req.user.email || '').toLowerCase() !== ADMIN_EMAIL) {
    const { data: profile, error: profileError } = await req.userSupabase.from('profiles').select('course_id').eq('id', req.user.id).maybeSingle();
    if (profileError || !profile?.course_id || material.course_id !== profile.course_id) return res.status(403).json({ error: 'This resource belongs to a different course.' });
  }
  if (material.is_paid) {
    const { data: subscription, error: subscriptionError } = await req.userSupabase.from('subscriptions')
      .select('id').eq('user_id', req.user.id).eq('status', 'active')
      .gt('expiry_date', new Date().toISOString()).limit(1).maybeSingle();
    if (subscriptionError) return res.status(500).json({ error: 'Could not verify your subscription.' });
    if (!subscription) return res.status(403).json({ error: 'This is premium material. Please activate a package to download it.' });
  }
  const { data: file, error: fileError } = await req.userSupabase.storage.from('materials').download(material.file_path);
  if (fileError || !file) return res.status(500).json({ error: 'Could not load this material.' });
  const input = Buffer.from(await file.arrayBuffer());
  const rawName = String(material.file_path || '').split('/').pop() || 'resource';
  const ext = (rawName.split('.').pop() || '').toLowerCase();
  const safeTitle = String(material.title || 'ScholarHub-resource').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'ScholarHub-resource';
  const fileName = safeTitle + (ext ? '.' + ext : '');
  let output = input;
  let contentType = 'application/octet-stream';
  try {
    if (ext === 'pdf') {
      const pdf = await PDFDocument.load(input);
      const normalizedStamp = await sharp(fs.readFileSync(WATERMARK_PATH)).png().toBuffer();
      const stamp = await pdf.embedPng(normalizedStamp);
      for (const page of pdf.getPages()) {
        const { width, height } = page.getSize();
        // Keep the stamp in the lower-right margin so it does not cover questions,
        // headings, diagrams, or other content near the top of past-paper pages.
        const stampWidth = Math.min(width * 0.18, 105);
        const stampHeight = stampWidth * stamp.height / stamp.width;
        const margin = 22;
        page.drawImage(stamp, {
          x: Math.max(margin, width - stampWidth - margin),
          y: margin + 12,
          width: stampWidth,
          height: stampHeight,
          opacity: 0.10
        });
        page.drawText('Downloaded from ScholarHub', { x: 24, y: 10, size: 7, color: rgb(0.38,0.43,0.52), opacity: 0.55 });
      }
      output = Buffer.from(await pdf.save());
      contentType = 'application/pdf';
    } else if (['jpg','jpeg','png','webp'].includes(ext)) {
      const metadata = await sharp(input).metadata();
      const stampWidth = Math.max(80, Math.round(metadata.width * 0.28));
      // Keep the existing stamp size and lower-right placement, but make it
      // translucent so text and diagrams remain readable beneath it.
      const stampRaw = await sharp(WATERMARK_PATH)
        .resize({ width: stampWidth })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      for (let i = 3; i < stampRaw.data.length; i += stampRaw.info.channels) {
        stampRaw.data[i] = Math.round(stampRaw.data[i] * 0.14);
      }
      const stamp = await sharp(stampRaw.data, { raw: stampRaw.info }).png().toBuffer();
      const stampMeta = await sharp(stamp).metadata();
      output = await sharp(input).composite([{ input: stamp, left: Math.max(0, metadata.width-stampMeta.width-12), top: Math.max(0, metadata.height-stampMeta.height-12), blend: 'over' }]).toBuffer();
      contentType = ({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[ext];
    } else if (ext === 'txt') {
      output = Buffer.concat([input, Buffer.from('\n\nDownloaded from ScholarHub | Learn Better. Revise Smarter.\n')]);
      contentType = 'text/plain; charset=utf-8';
    } else {
      return res.status(415).json({ error: 'This file format needs a dedicated watermark converter. It has not been modified; please contact the administrator for a branded copy.' });
    }
  } catch (processingError) {
    console.error('ScholarHub watermark processing failed:', ext, processingError.message);
    return res.status(500).json({ error: 'We could not prepare the watermarked download. Please try again.' });
  }
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(fileName));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(output);
});

app.get('/api/materials/:id/content', authenticate, async (req, res) => {
  const { data: material, error } = await req.userSupabase
    .from('materials')
    .select('id,title,file_path,is_paid,course_id')
    .eq('id', req.params.id)
    .maybeSingle();
  if (error) return res.status(500).json({ error: 'Could not find this material. Please try again.' });
  if (!material) return res.status(404).json({ error: 'This material is no longer available.' });
  if (String(req.user.email || '').toLowerCase() !== ADMIN_EMAIL) {
    const { data: studentProfile, error: profileError } = await req.userSupabase.from('profiles').select('course_id').eq('id', req.user.id).maybeSingle();
    if (profileError || !studentProfile?.course_id || material.course_id !== studentProfile.course_id) return res.status(403).json({ error: 'This resource belongs to a different course and is not available to your account.' });
  }

  if (material.is_paid) {
    const { data: subscription, error: subscriptionError } = await req.userSupabase
      .from('subscriptions')
      .select('id')
      .eq('user_id', req.user.id)
      .eq('status', 'active')
      .gt('expiry_date', new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (subscriptionError) return res.status(500).json({ error: 'Could not verify your subscription.' });
    if (!subscription) return res.status(403).json({ error: 'This is premium material. Please activate a package to open it.' });
  }

  const rawName = String(material.file_path || '').split('/').pop() || 'academic-material';
  const extension = rawName.includes('.') ? rawName.split('.').pop().toLowerCase() : '';
  const mimeTypes = { pdf:'application/pdf', doc:'application/msword', docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ppt:'application/vnd.ms-powerpoint', pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation', txt:'text/plain; charset=utf-8', jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp' };
  const { data: file, error: fileError } = await req.userSupabase.storage.from('materials').download(material.file_path);
  if (fileError || !file) return res.status(500).json({ error: 'Could not load this material. Please try again.' });

  const safeTitle = String(material.title || 'academic-material').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'academic-material';
  const fileName = safeTitle + (extension ? '.' + extension : '');
  res.setHeader('Content-Type', mimeTypes[extension] || 'application/octet-stream');
  res.setHeader('Content-Disposition', "inline; filename*=UTF-8''" + encodeURIComponent(fileName));
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.send(Buffer.from(await file.arrayBuffer()));
});

app.get('/api/referrals', authenticate, async (req, res) => {
  const referralCode = 'SH' + String(req.user.id).replace(/-/g, '').slice(0, 10).toUpperCase();
  const baseUrl = String(process.env.APP_URL || 'https://scholarhub-kofc.onrender.com').replace(/\/$/, '');
  const referralLink = baseUrl + '/signup?ref=' + encodeURIComponent(referralCode);
  let totalReferred = 0;
  try {
    const { count, error } = await req.userSupabase.from('referrals').select('id', { count: 'exact', head: true }).eq('referrer_id', req.user.id);
    if (!error) totalReferred = count || 0;
  } catch (_) {}
  return res.json({ referral_code: referralCode, referral_link: referralLink, total_referred: totalReferred, joined_count: totalReferred });
});

app.get('/api/push/config', authenticate, (_req, res) => res.json({ enabled: pushConfigured, publicKey: pushConfigured ? process.env.VAPID_PUBLIC_KEY : null }));
app.post('/api/push/subscribe', authenticate, async (req, res) => {
  if (!pushConfigured) return res.status(503).json({ error: 'Push notifications are not configured on the server yet.' });
  const sub = req.body || {};
  if (!sub.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) return res.status(400).json({ error: 'Invalid browser push subscription.' });
  const { error } = await req.userSupabase.from('push_subscriptions').upsert({ user_id: req.user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, updated_at: new Date().toISOString() }, { onConflict: 'endpoint' });
  if (error) return res.status(500).json({ error: 'Could not save this device subscription. Run the push notifications migration.' });
  return res.json({ message: 'Push notifications enabled on this device.' });
});
app.delete('/api/push/subscribe', authenticate, async (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  if (!endpoint) return res.status(400).json({ error: 'Device endpoint is required.' });
  const { error } = await req.userSupabase.from('push_subscriptions').delete().eq('user_id', req.user.id).eq('endpoint', endpoint);
  if (error) return res.status(500).json({ error: 'Could not disable push notifications.' });
  return res.json({ message: 'Push notifications disabled on this device.' });
});
app.get('/api/notifications', authenticate, async (req, res) => {
  const { data, error } = await req.userSupabase
    .from('notifications')
    .select('id,title,message,created_at,target_course_id,target_year')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return res.status(500).json({ error: 'Could not load notifications.' });
  return res.json({ notifications: data || [] });
});

app.delete('/api/admin/materials/:id', authenticate, requireAdmin, async (req, res) => {
  const client = req.userSupabase;
  const { data: material, error: findError } = await client
    .from('materials').select('id,file_path').eq('id', req.params.id).maybeSingle();
  if (findError) return res.status(500).json({ error: 'Could not find the material record.' });
  if (!material) return res.status(404).json({ error: 'This material has already been deleted.' });

  const { error: deleteError } = await client.from('materials').delete().eq('id', material.id);
  if (deleteError) return res.status(400).json({ error: 'Could not delete the material record: ' + deleteError.message });

  const { error: storageError } = await client.storage.from('materials').remove([material.file_path]);
  if (storageError) return res.status(500).json({ error: 'The material record was deleted, but its stored file could not be removed. Storage cleanup may be needed.' });
  return res.json({ message: 'Material and stored file deleted successfully.' });
});

app.post('/api/admin/notifications', authenticate, requireAdmin, async (req, res) => {
  const title = String(req.body.title || '').trim();
  const message = String(req.body.message || '').trim();
  if (!title || !message) return res.status(400).json({ error: 'Enter both a notification title and message.' });
  if (title.length > 180 || message.length > 5000) return res.status(400).json({ error: 'Title or message is too long.' });
  const { data, error } = await req.userSupabase
    .from('notifications')
    .insert({ title, message, created_by: req.user.id })
    .select('id,title,message,created_at')
    .single();
  if (error) return res.status(500).json({ error: 'Could not publish notification. Check the notifications table permissions.' });
  const push = await sendPushToAll(req.userSupabase, { title, body: message, url: '/dashboard', tag: data.id });
  return res.status(201).json({ message: push.skipped ? 'Announcement published in portal; browser push is not configured yet.' : 'Announcement published and push sent to ' + push.sent + ' subscribed device(s).', notification: data, push });
});

app.get('/api/support',authenticate,async(req,res)=>{const q=await req.userSupabase.from('support_threads').select('id,subject,status,created_at,updated_at').eq('user_id',req.user.id).order('updated_at',{ascending:false});if(q.error)return res.status(500).json({error:'Help Center database missing. Run its Supabase migration.'});const ids=q.data.map(t=>t.id);let ms=[];if(ids.length){const m=await req.userSupabase.from('support_messages').select('id,thread_id,sender_role,message,created_at').in('thread_id',ids).order('created_at');if(m.error)return res.status(500).json({error:'Unable to load messages.'});ms=m.data;}res.json({threads:q.data.map(t=>({...t,messages:ms.filter(m=>m.thread_id===t.id)}))});});
app.post('/api/support',authenticate,async(req,res)=>{const subject=String(req.body?.subject||'').trim(),message=String(req.body?.message||'').trim();if(!subject||!message)return res.status(400).json({error:'Subject and message are required.'});if(subject.length>160||message.length>5000)return res.status(400).json({error:'Message length exceeded.'});const t=await req.userSupabase.from('support_threads').insert({user_id:req.user.id,subject,status:'open'}).select('id').single();if(t.error)return res.status(500).json({error:'Could not create support request. Run the migration.'});const m=await req.userSupabase.from('support_messages').insert({thread_id:t.data.id,sender_id:req.user.id,sender_role:'student',message});if(m.error)return res.status(500).json({error:'Could not send message.'});res.status(201).json({message:'Request sent to Help Center.',thread_id:t.data.id});});
app.post('/api/support/:id/messages',authenticate,async(req,res)=>{const message=String(req.body?.message||'').trim();if(!message||message.length>5000)return res.status(400).json({error:'Enter a message up to 5000 characters.'});const t=await req.userSupabase.from('support_threads').select('id').eq('id',req.params.id).eq('user_id',req.user.id).maybeSingle();if(t.error||!t.data)return res.status(404).json({error:'Conversation not found.'});const m=await req.userSupabase.from('support_messages').insert({thread_id:t.data.id,sender_id:req.user.id,sender_role:'student',message});if(m.error)return res.status(500).json({error:'Reply could not be sent.'});await req.userSupabase.from('support_threads').update({status:'open',updated_at:new Date().toISOString()}).eq('id',t.data.id);res.json({message:'Reply sent.'});});
app.get('/api/admin/support',authenticate,requireAdmin,async(req,res)=>{const q=await req.userSupabase.from('support_threads').select('id,user_id,subject,status,created_at,updated_at').order('updated_at',{ascending:false});if(q.error)return res.status(500).json({error:'Could not load Help Center requests. Run the migration.'});const ids=q.data.map(t=>t.id);let ms=[];if(ids.length){const m=await req.userSupabase.from('support_messages').select('id,thread_id,sender_id,sender_role,message,created_at').in('thread_id',ids).order('created_at');if(m.error)return res.status(500).json({error:'Unable to load messages.'});ms=m.data;}res.json({threads:q.data.map(t=>({...t,messages:ms.filter(m=>m.thread_id===t.id)}))});});
app.post('/api/admin/support/:id/messages',authenticate,requireAdmin,async(req,res)=>{const message=String(req.body?.message||'').trim();if(!message||message.length>5000)return res.status(400).json({error:'Enter a reply up to 5000 characters.'});const t=await req.userSupabase.from('support_threads').select('id').eq('id',req.params.id).maybeSingle();if(t.error||!t.data)return res.status(404).json({error:'Support request not found.'});const m=await req.userSupabase.from('support_messages').insert({thread_id:t.data.id,sender_id:req.user.id,sender_role:'admin',message});if(m.error)return res.status(500).json({error:'Reply could not be sent.'});await req.userSupabase.from('support_threads').update({status:'answered',updated_at:new Date().toISOString()}).eq('id',t.data.id);res.json({message:'Reply sent to learner.'});});
app.get('/api/admin/courses', authenticate, requireAdmin, async (req, res) => {
  const { data, error } = await req.userSupabase.from('courses').select('id,name').order('name');
  if (error) return res.status(500).json({ error: 'Could not load the course list. Run the course access migration in Supabase.' });
  return res.json({ courses: data || [] });
});
app.get('/api/admin/summary', authenticate, requireAdmin, async (req, res) => {
  const [profiles, materials, notifications] = await Promise.all([
    req.userSupabase.from('profiles').select('id', { count: 'exact', head: true }),
    req.userSupabase.from('materials').select('id', { count: 'exact', head: true }),
    req.userSupabase.from('notifications').select('id', { count: 'exact', head: true })
  ]);
  return res.json({ users: profiles.count || 0, materials: materials.count || 0, notifications: notifications.count || 0 });
});
app.post('/api/admin/materials', authenticate, requireAdmin, upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a lecture note or revision file to upload.' });
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  const isPaid = String(req.body.is_paid || 'false') === 'true';
  const materialType = String(req.body.material_type || '');
  const courseId = String(req.body.course_id || '').trim();
  if (!['notes', 'papers'].includes(materialType)) return res.status(400).json({ error: 'Choose whether this upload is Notes or Past Papers.' });
  if (!title) return res.status(400).json({ error: 'Material title is required.' });
  if (!courseId) return res.status(400).json({ error: 'Choose the course this material belongs to.' });
  const { data: targetCourse, error: targetCourseError } = await req.userSupabase.from('courses').select('id').eq('id', courseId).maybeSingle();
  if (targetCourseError || !targetCourse) return res.status(400).json({ error: 'Choose a valid course for this upload.' });
  const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = req.user.id + '/' + Date.now() + '-' + safeName;
  const client = req.userSupabase;
  const { error: storageError } = await client.storage.from('materials').upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
  if (storageError) return res.status(400).json({ error: 'File upload failed: ' + storageError.message + '. Check the private materials bucket and Storage policies in supabase/schema.sql.' });
  const { data, error } = await client.from('materials').insert({
    title, description: description || null, file_path: storagePath, is_paid: isPaid, material_type: materialType, course_id: courseId, uploaded_by: req.user.id
  }).select('id,title,description,file_path,is_paid,material_type,course_id,created_at').single();
  if (error) {
    await client.storage.from('materials').remove([storagePath]);
    return res.status(400).json({ error: 'File uploaded but database record failed: ' + error.message });
  }
  await sendPushToAll(req.userSupabase, { title: 'New ' + (materialType === 'papers' ? 'past paper' : 'lecture notes') + ' added', body: title, url: '/dashboard', tag: data.id });
  return res.status(201).json({ message: 'Material uploaded successfully.', material: data });
});
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File size must be 20 MB or less.' });
  return res.status(400).json({ error: err.message || 'Request failed.' });
});
app.listen(PORT, () => console.log(`ScholarHub running on port ${PORT}`));
