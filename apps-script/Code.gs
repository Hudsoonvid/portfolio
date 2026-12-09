/**
 * Portfolio loader for Google Apps Script.
 *
 * Serves the portfolio page (index.html + projects.json from the GitHub repo)
 * as a web app, so it can be embedded in Google Sites by URL. Push to GitHub and
 * the Sites page picks the change up within a few minutes, with no copy/paste.
 *
 * Setup steps are in apps-script/README.md.
 */

var CONFIG = {
  OWNER: 'Hudsoonvid',
  REPO: 'portfolio',
  BRANCH: 'main',            // override with Script Property BRANCH
  PAGE: 'index.html',
  DATA: 'projects.json',
  CACHE_SECONDS: 300,        // how long a fetched copy is reused (auto-update delay)
  STALE_SECONDS: 21600,      // fallback copy if GitHub is unreachable (max for CacheService)
  CLASSROOM: false,          // true = add Classroom coursework (see README, off by default)
  CLASSROOM_COURSE_MATCH: '' // only courses whose name contains this text; blank = all
};

/* ------------------------------------------------------------------ */
/* Web app entry points                                                */
/* ------------------------------------------------------------------ */

function doGet(e) {
  if (e && e.parameter && e.parameter.refresh === '1') clearCache_();

  var page = getText_('page', CONFIG.PAGE);
  var data = {};
  try { data = JSON.parse(getText_('data', CONFIG.DATA)); } catch (err) { data = {}; }

  if (CONFIG.CLASSROOM) {
    var cw = getClassroom_();
    if (cw) { data.classwork = cw; data.classroomLive = true; }
  }

  var html = inject_(page, data);
  return HtmlService.createHtmlOutput(html)
    .setTitle((data.name || 'Portfolio') + ' | Portfolio')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * Optional: point a GitHub webhook (push events, content type JSON) at
 *   <web app URL>?key=<your WEBHOOK_SECRET script property>
 * to refresh the page the moment you push. GitHub may report a redirect for
 * this URL; the cache is still cleared before the redirect happens.
 */
function doPost(e) {
  var secret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
  if (!secret || !e || !e.parameter || e.parameter.key !== secret) {
    return ContentService.createTextOutput('forbidden');
  }
  clearCache_();
  return ContentService.createTextOutput('refreshed');
}

/* ------------------------------------------------------------------ */
/* GitHub fetch + cache                                                */
/* ------------------------------------------------------------------ */

function branch_() {
  return PropertiesService.getScriptProperties().getProperty('BRANCH') || CONFIG.BRANCH;
}

function fetchRaw_(path) {
  var url = 'https://raw.githubusercontent.com/' + CONFIG.OWNER + '/' + CONFIG.REPO + '/' +
            branch_() + '/' + path + '?cb=' + Date.now();
  var headers = {};
  var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN'); // only for private repos
  if (token) headers.Authorization = 'token ' + token;
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: headers });
  if (res.getResponseCode() !== 200) throw new Error('GitHub returned ' + res.getResponseCode() + ' for ' + path);
  return res.getContentText('UTF-8');
}

// CacheService values are limited to 100 KB, so long text is stored in chunks.
function cachePut_(key, text, seconds) {
  var cache = CacheService.getScriptCache(), size = 90000, n = Math.ceil(text.length / size), all = {};
  for (var i = 0; i < n; i++) all[key + ':' + i] = text.substr(i * size, size);
  all[key + ':n'] = String(n);
  cache.putAll(all, seconds);
}

function cacheGet_(key) {
  var cache = CacheService.getScriptCache(), n = parseInt(cache.get(key + ':n'), 10);
  if (!n) return null;
  var keys = [];
  for (var i = 0; i < n; i++) keys.push(key + ':' + i);
  var got = cache.getAll(keys), out = '';
  for (var j = 0; j < n; j++) {
    if (got[key + ':' + j] == null) return null;
    out += got[key + ':' + j];
  }
  return out;
}

function getText_(name, path) {
  var fresh = cacheGet_(name);
  if (fresh !== null) return fresh;
  try {
    var text = fetchRaw_(path);
    cachePut_(name, text, CONFIG.CACHE_SECONDS);
    cachePut_(name + '_stale', text, CONFIG.STALE_SECONDS);
    return text;
  } catch (err) {
    var stale = cacheGet_(name + '_stale');
    if (stale !== null) return stale;
    throw err;
  }
}

function clearCache_() {
  var cache = CacheService.getScriptCache(), keys = [];
  ['page', 'data', 'page_stale', 'data_stale', 'classroom'].forEach(function (k) {
    keys.push(k + ':n');
    for (var i = 0; i < 6; i++) keys.push(k + ':' + i);
  });
  cache.removeAll(keys);
}

// Replaces the default data block in index.html with the fresh projects.json.
function inject_(page, data) {
  var json = JSON.stringify(data).replace(/</g, '\\u003c');
  var re = /(<script id="pdata" type="application\/json">)[\s\S]*?(<\/script>)/;
  if (!re.test(page)) return page;
  return page.replace(re, function (m, a, b) { return a + json + b; });
}

/* ------------------------------------------------------------------ */
/* Optional Google Classroom feed                                      */
/* ------------------------------------------------------------------ */
// Shows titles, course names, due dates and a simple status only. No grades,
// comments or attachments. It runs as the account that deploys the script, so
// turn it on only if you are happy for these titles to be public on the site.

function getClassroom_() {
  if (typeof Classroom === 'undefined') return null;
  var cached = cacheGet_('classroom');
  if (cached) { try { return JSON.parse(cached); } catch (e) {} }
  try {
    var out = [], match = (CONFIG.CLASSROOM_COURSE_MATCH || '').toLowerCase();
    var courses = Classroom.Courses.list({ studentId: 'me', courseStates: ['ACTIVE'], pageSize: 20 }).courses || [];
    courses.forEach(function (c) {
      if (match && c.name.toLowerCase().indexOf(match) < 0) return;
      var work = Classroom.Courses.CourseWork.list(c.id, { pageSize: 15, orderBy: 'updateTime desc' }).courseWork || [];
      work.forEach(function (w) {
        var state = 'NEW';
        try {
          var subs = Classroom.Courses.CourseWork.StudentSubmissions.list(c.id, w.id, { userId: 'me' }).studentSubmissions || [];
          if (subs.length) state = subs[0].state;
        } catch (e) {}
        out.push({
          title: w.title,
          course: c.name,
          status: { TURNED_IN: 'Turned in', RETURNED: 'Returned', RECLAIMED_BY_STUDENT: 'In progress', CREATED: 'Assigned', NEW: 'Assigned' }[state] || 'Assigned',
          due: w.dueDate ? (w.dueDate.month + '/' + w.dueDate.day + '/' + w.dueDate.year) : '',
          note: ''
        });
      });
    });
    out = out.slice(0, 20);
    cachePut_('classroom', JSON.stringify(out), 600);
    return out;
  } catch (err) {
    return null; // fall back to the classwork in projects.json
  }
}

/* ------------------------------------------------------------------ */
/* Helpers you can run from the editor                                 */
/* ------------------------------------------------------------------ */

// Run once to confirm GitHub can be reached. Check View > Logs.
function testFetch() {
  clearCache_();
  var page = getText_('page', CONFIG.PAGE), data = getText_('data', CONFIG.DATA);
  Logger.log('index.html: %s characters, projects.json: %s characters', page.length, data.length);
}

// Run once if you want the push webhook: edit the value, run, then delete the value again.
function setWebhookSecret() {
  PropertiesService.getScriptProperties().setProperty('WEBHOOK_SECRET', 'change-me-to-a-long-random-string');
}
