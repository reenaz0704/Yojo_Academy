/* Yojo Student Academy · Resume builder (owner, 6 Nov)
   Opened from Placement Mission ("Resume") and from My Resume in the Training Grid sidebar.
   - Pick one of several professional designs; every design renders the same resume data.
   - Edit every section in the panel; the preview updates as you type.
   - Add courses, labs, projects and internships done in the portal with "Add from portal".
   - Saved per student in this browser; Print / Save as PDF from the preview.
   Data comes from window.YojoResumeSource(): the demo pages or the live Academy (academy-live.js) provide it. */
(function () {
  'use strict';
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var uid = function () { return Math.random().toString(36).slice(2, 9); };

  /* ---------- the resume model ---------- */
  var SECTIONS = {
    summary: { t: 'Professional summary', kind: 'text' },
    experience: { t: 'Experience', kind: 'list', f: [['title', 'Job title'], ['org', 'Company'], ['place', 'City'], ['from', 'From'], ['to', 'To'], ['desc', 'What you did (one point per line)', 'area']] },
    internships: { t: 'Internships', kind: 'list', f: [['title', 'Role'], ['org', 'Organisation'], ['from', 'From'], ['to', 'To'], ['desc', 'What you did (one point per line)', 'area']] },
    education: { t: 'Education', kind: 'list', f: [['title', 'Degree / course'], ['org', 'Institution'], ['from', 'From'], ['to', 'To'], ['desc', 'Grade, CGPA or notes', 'area']] },
    projects: { t: 'Projects', kind: 'list', f: [['title', 'Project name'], ['org', 'Tools / skills'], ['link', 'Link (GitHub, demo)'], ['desc', 'What you built (one point per line)', 'area']] },
    courses: { t: 'Courses and training', kind: 'list', f: [['title', 'Course'], ['org', 'Provider'], ['to', 'Completed'], ['desc', 'Notes', 'area']] },
    labs: { t: 'Hands-on labs', kind: 'list', f: [['title', 'Lab'], ['org', 'Platform'], ['to', 'Date'], ['desc', 'What you practised', 'area']] },
    certifications: { t: 'Certifications', kind: 'list', f: [['title', 'Certificate'], ['org', 'Issuer'], ['to', 'Year'], ['link', 'Credential link']] },
    skills: { t: 'Skills', kind: 'tags' },
    languages: { t: 'Languages', kind: 'tags' },
    achievements: { t: 'Achievements', kind: 'list', f: [['title', 'Achievement'], ['to', 'Year'], ['desc', 'Details', 'area']] },
    custom: { t: 'Additional information', kind: 'text' }
  };
  var DEFAULT_ORDER = ['summary', 'experience', 'internships', 'projects', 'labs', 'courses', 'education', 'certifications', 'skills', 'languages', 'achievements', 'custom'];
  var TEMPLATES = [
    ['classic', 'Classic', 'Traditional single column, serif headings'],
    ['modern', 'Modern', 'Coloured sidebar with contact and skills'],
    ['minimal', 'Minimal', 'Clean, lots of white space'],
    ['executive', 'Executive', 'Bold header band, two-column body'],
    ['tech', 'Tech', 'Monospace accents for security roles'],
    ['timeline', 'Timeline', 'Dated entries on a vertical line']
  ];
  var FONTS = [['Inter, Segoe UI, Arial, sans-serif', 'Sans'], ['Georgia, "Times New Roman", serif', 'Serif'], ['"Trebuchet MS", Verdana, sans-serif', 'Humanist'], ['"JetBrains Mono", Consolas, monospace', 'Mono']];
  var COLORS = ['#0B3D91', '#0E7C66', '#7A1F5C', '#B23A00', '#222222', '#3B5BDB'];

  function list(v) { return Array.isArray(v) ? v.filter(Boolean).map(String) : typeof v === 'string' ? v.split(/\s*[,;\n]\s*/).filter(Boolean) : []; }
  function blank(src) {
    var p = Object.assign({}, src.profile || {});
    p.skills = list(p.skills); p.certifications = list(p.certifications);
    var r = {
      v: 1, template: 'modern', accent: COLORS[0], font: FONTS[0][0], size: 10.5, spacing: 1.35, initials: true,
      order: DEFAULT_ORDER.slice(), hidden: { experience: true, achievements: true, custom: true, languages: true },
      personal: { name: p.name || '', headline: p.headline || '', email: p.email || '', phone: p.phone || '', city: p.city || '', linkedin: '', github: '', website: '' },
      summary: p.objective || '', custom: '',
      skills: (p.skills || []).slice(), languages: ['English'],
      experience: [], internships: [], projects: [], courses: [], labs: [], certifications: [], achievements: [],
      education: p.education && (p.education.institution || p.education.level) ? [{ id: uid(), title: [p.education.level, p.education.stream].filter(Boolean).join(', '), org: p.education.institution || '', from: '', to: p.education.gradYear ? String(p.education.gradYear) : '', desc: p.education.cgpa ? 'CGPA ' + p.education.cgpa : '' }] : []
    };
    (p.certifications || []).forEach(function (c) { r.certifications.push({ id: uid(), title: c, org: '', to: '', link: '' }); });
    return r;
  }

  /* ---------- portal items that can be added ---------- */
  function portalItems(src) {
    var out = [];
    (src.courses || []).forEach(function (c) { out.push({ sec: 'courses', key: 'c:' + c.title, label: c.title, sub: c.done ? 'Completed' : 'In progress' + (c.pct != null ? ' · ' + c.pct + '%' : ''), item: { title: c.title, org: 'Yojo Cyber Academy', to: c.done ? (c.at || '') : 'In progress', desc: c.desc || '' } }); });
    (src.labs || []).forEach(function (l) { out.push({ sec: 'labs', key: 'l:' + l.code, label: l.code + ' · ' + l.title, sub: 'Lab cleared', item: { title: l.title + ' (' + l.code + ')', org: 'Yojo Cyber Academy labs', to: l.at || '', desc: l.desc || '' } }); });
    (src.projects || []).forEach(function (p) { out.push({ sec: 'projects', key: 'p:' + p.title, label: p.title, sub: 'Portfolio project' + (p.status ? ' · ' + p.status : ''), item: { title: p.title, org: p.skills || '', link: p.link || '', desc: p.desc || '' } }); });
    (src.internships || []).forEach(function (i) { out.push({ sec: 'internships', key: 'i:' + i.title, label: i.title, sub: 'Internship' + (i.status ? ' · ' + i.status : ''), item: { title: i.title, org: i.org || 'Yojo Solutions', from: i.from || '', to: i.to || '', desc: i.desc || '' } }); });
    (src.certificates || []).forEach(function (c) { out.push({ sec: 'certifications', key: 'z:' + c.title, label: c.title, sub: 'Yojo certificate', item: { title: c.title, org: 'Yojo Cyber Academy', to: c.at || '', link: '' } }); });
    return out;
  }

  /* ---------- rendering the resume (same data, six designs) ---------- */
  function lines(t) { return String(t || '').split('\n').map(function (x) { return x.replace(/^[•\-\*]\s*/, '').trim(); }).filter(Boolean); }
  function link(u) { if (!u) return ''; var h = /^https?:\/\//i.test(u) ? u : 'https://' + u; return '<a href="' + E(h) + '" target="_blank" rel="noopener">' + E(u.replace(/^https?:\/\//, '')) + '</a>'; }
  function dates(x) { return [x.from, x.to].filter(Boolean).map(E).join(' – '); }
  function entry(x, sec) {
    var d = lines(x.desc), meta = [x.org, x.place].filter(Boolean).map(E).join(' · ');
    return '<div class="rv-entry"><div class="rv-row"><b>' + E(x.title) + '</b><span class="rv-date">' + dates(x) + '</span></div>' +
      (meta || x.link ? '<div class="rv-meta">' + meta + (x.link ? (meta ? ' · ' : '') + link(x.link) : '') + '</div>' : '') +
      (d.length > 1 || (d.length && /experience|internships|projects/.test(sec)) ? '<ul>' + d.map(function (l) { return '<li>' + E(l) + '</li>'; }).join('') + '</ul>' : d.length ? '<p>' + E(d[0]) + '</p>' : '') + '</div>';
  }
  function sectionHtml(r, k) {
    var S = SECTIONS[k]; if (r.hidden[k]) return '';
    var title = (r.titles && r.titles[k]) || S.t, body;
    if (S.kind === 'text') { if (!String(r[k] || '').trim()) return ''; body = lines(r[k]).map(function (p) { return '<p>' + E(p) + '</p>'; }).join(''); }
    else if (S.kind === 'tags') { if (!Array.isArray(r[k])) r[k] = list(r[k]); if (!r[k].length) return ''; body = '<div class="rv-tags">' + r[k].map(function (t) { return '<span>' + E(t) + '</span>'; }).join('') + '</div>'; }
    else { var list = (r[k] || []).filter(function (x) { return x.title; }); if (!list.length) return ''; body = list.map(function (x) { return entry(x, k); }).join(''); }
    return '<section class="rv-sec" data-sec="' + k + '"><h3>' + E(title) + '</h3>' + body + '</section>';
  }
  function contact(r, sep) {
    var p = r.personal;
    return [p.email && E(p.email), p.phone && E(p.phone), p.city && E(p.city), p.linkedin && link(p.linkedin), p.github && link(p.github), p.website && link(p.website)].filter(Boolean).join(sep);
  }
  function initials(n) { return String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0].toUpperCase(); }).join(''); }
  function render(r) {
    var p = r.personal, t = r.template, side = ['skills', 'languages', 'certifications'];
    var head = '<header class="rv-head">' + (r.initials ? '<span class="rv-ini">' + E(initials(p.name)) + '</span>' : '') + '<div><h1>' + E(p.name || 'Your name') + '</h1>' + (p.headline ? '<p class="rv-headline">' + E(p.headline) + '</p>' : '') + '<p class="rv-contact">' + contact(r, ' <i>|</i> ') + '</p></div></header>';
    var body;
    if (t === 'modern') {
      body = '<div class="rv-cols"><aside class="rv-side">' + (r.initials ? '<span class="rv-ini">' + E(initials(p.name)) + '</span>' : '') + '<h1>' + E(p.name || 'Your name') + '</h1>' + (p.headline ? '<p class="rv-headline">' + E(p.headline) + '</p>' : '') +
        '<section class="rv-sec"><h3>Contact</h3><p class="rv-contact">' + contact(r, '<br>') + '</p></section>' + r.order.filter(function (k) { return side.indexOf(k) >= 0; }).map(function (k) { return sectionHtml(r, k); }).join('') + '</aside>' +
        '<main class="rv-main">' + r.order.filter(function (k) { return side.indexOf(k) < 0; }).map(function (k) { return sectionHtml(r, k); }).join('') + '</main></div>';
    } else if (t === 'executive') {
      body = head + '<div class="rv-cols"><main class="rv-main">' + r.order.filter(function (k) { return side.indexOf(k) < 0; }).map(function (k) { return sectionHtml(r, k); }).join('') + '</main><aside class="rv-side">' + r.order.filter(function (k) { return side.indexOf(k) >= 0; }).map(function (k) { return sectionHtml(r, k); }).join('') + '</aside></div>';
    } else body = head + r.order.map(function (k) { return sectionHtml(r, k); }).join('');
    return '<div class="rv rv-' + t + '" style="--rv-accent:' + E(r.accent) + ';--rv-font:' + E(r.font) + ';--rv-size:' + (+r.size || 10.5) + 'pt;--rv-lh:' + (+r.spacing || 1.35) + '">' + body + '</div>';
  }

  var CSS = '.rv{font-family:var(--rv-font);font-size:var(--rv-size);line-height:var(--rv-lh);color:#1d2330;background:#fff;padding:32px 36px;min-height:1050px;box-sizing:border-box;text-align:left}' +
    '.rv h1{font-size:2.1em;margin:0;line-height:1.1;color:#111}.rv h3{font-size:.95em;text-transform:uppercase;letter-spacing:.08em;color:var(--rv-accent);margin:1.1em 0 .45em;padding-bottom:.25em;border-bottom:1.5px solid var(--rv-accent)}' +
    '.rv p{margin:.15em 0}.rv ul{margin:.2em 0 .2em 1.1em;padding:0}.rv li{margin:.1em 0}.rv a{color:var(--rv-accent);text-decoration:none}' +
    '.rv-headline{font-size:1.15em;color:var(--rv-accent);margin:.2em 0}.rv-contact{color:#555;font-size:.92em}.rv-contact i{color:#bbb;font-style:normal;margin:0 .2em}' +
    '.rv-head{display:flex;gap:16px;align-items:center;margin-bottom:.4em}.rv-ini{display:inline-grid;place-items:center;width:58px;height:58px;border-radius:50%;background:var(--rv-accent);color:#fff;font-weight:700;font-size:1.3em;flex:none}' +
    '.rv-entry{margin:.2em 0 .7em;break-inside:avoid}.rv-row{display:flex;justify-content:space-between;gap:12px}.rv-date{color:#666;font-size:.9em;white-space:nowrap}.rv-meta{color:#555;font-style:italic;font-size:.93em}' +
    '.rv-tags{display:flex;flex-wrap:wrap;gap:5px}.rv-tags span{border:1px solid var(--rv-accent);color:var(--rv-accent);border-radius:999px;padding:1px 9px;font-size:.9em}' +
    '.rv-cols{display:grid;grid-template-columns:32% 1fr;gap:26px}' +
    /* classic */ '.rv-classic .rv-head{flex-direction:column;text-align:center;border-bottom:2px solid #222;padding-bottom:.6em}.rv-classic .rv-ini{display:none}.rv-classic h1{font-family:Georgia,serif}.rv-classic h3{font-family:Georgia,serif;color:#111;border-color:#111;text-align:left}' +
    /* modern */ '.rv-modern{padding:0}.rv-modern .rv-cols{min-height:1050px;gap:0}.rv-modern .rv-side{background:var(--rv-accent);color:#fff;padding:32px 22px}.rv-modern .rv-side h1{color:#fff;font-size:1.7em}.rv-modern .rv-side .rv-headline,.rv-modern .rv-side .rv-contact,.rv-modern .rv-side a{color:#eef}.rv-modern .rv-side h3{color:#fff;border-color:rgba(255,255,255,.6)}.rv-modern .rv-side .rv-tags span{border-color:#fff;color:#fff}.rv-modern .rv-side .rv-ini{background:#fff;color:var(--rv-accent);margin-bottom:12px}.rv-modern .rv-side .rv-date,.rv-modern .rv-side .rv-meta{color:#dde}.rv-modern .rv-main{padding:32px 30px}' +
    /* minimal */ '.rv-minimal{padding:44px 52px}.rv-minimal .rv-ini{display:none}.rv-minimal h1{font-weight:300;letter-spacing:.02em}.rv-minimal h3{border:0;color:#888;font-weight:600;letter-spacing:.18em;font-size:.8em}.rv-minimal .rv-tags span{border:0;background:#f1f2f4;color:#333}' +
    /* executive */ '.rv-executive{padding:0}.rv-executive .rv-head{background:var(--rv-accent);color:#fff;padding:28px 36px;margin:0 0 10px}.rv-executive .rv-head h1,.rv-executive .rv-head .rv-headline,.rv-executive .rv-head .rv-contact,.rv-executive .rv-head a{color:#fff}.rv-executive .rv-head .rv-ini{background:#fff;color:var(--rv-accent)}.rv-executive .rv-cols{grid-template-columns:1fr 30%;padding:0 36px 32px}.rv-executive h3{border-width:0 0 0 4px;padding-left:8px}' +
    /* tech */ '.rv-tech{background:#fbfcfd}.rv-tech h1{font-family:"JetBrains Mono",Consolas,monospace}.rv-tech h1::before{content:"> ";color:var(--rv-accent)}.rv-tech h3{font-family:"JetBrains Mono",Consolas,monospace;border-bottom-style:dashed;text-transform:none;letter-spacing:0}.rv-tech h3::before{content:"## ";opacity:.6}.rv-tech .rv-tags span{border-radius:4px;font-family:Consolas,monospace}.rv-tech .rv-ini{border-radius:8px}' +
    /* timeline */ '.rv-timeline .rv-entry{position:relative;padding-left:18px;border-left:2px solid var(--rv-accent);margin-left:6px}.rv-timeline .rv-entry::before{content:"";position:absolute;left:-7px;top:.35em;width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid var(--rv-accent)}.rv-timeline .rv-ini{border-radius:12px}' +
    /* builder */ '.rb{display:grid;grid-template-columns:minmax(300px,420px) 1fr;gap:1rem;align-items:start}.rb-panel{display:grid;gap:.8rem;max-height:calc(100vh - 160px);overflow:auto;padding-right:.3rem}.rb-panel details{border:1px solid var(--line,rgba(255,255,255,.12));border-radius:12px;padding:.5rem .75rem;background:var(--surface,rgba(255,255,255,.03))}.rb-panel summary{cursor:pointer;font-weight:600;display:flex;gap:.5rem;align-items:center}.rb-panel summary .rb-tools{margin-left:auto;display:flex;gap:.25rem}' +
    '.rb-panel label{display:grid;gap:.2rem;font-size:.8rem;color:var(--muted,#9fb0c8);margin:.35rem 0}.rb-panel input,.rb-panel textarea,.rb-panel select{width:100%;box-sizing:border-box}.rb-item{border:1px dashed var(--line,rgba(255,255,255,.15));border-radius:10px;padding:.5rem;margin:.5rem 0}.rb-item .rb-tools{display:flex;gap:.25rem;justify-content:flex-end}' +
    '.rb-tpls{display:grid;grid-template-columns:repeat(3,1fr);gap:.5rem}.rb-tpl{border:2px solid transparent;border-radius:10px;padding:.3rem;background:rgba(255,255,255,.04);cursor:pointer;text-align:center;font-size:.75rem;color:inherit}.rb-tpl[aria-pressed=true]{border-color:var(--neon,#00F0FF)}.rb-thumb{height:120px;overflow:hidden;border-radius:6px;background:#fff;position:relative}.rb-thumb>.rv{transform:scale(.16);transform-origin:0 0;width:625%;pointer-events:none}' +
    '.rb-colors{display:flex;gap:.35rem;flex-wrap:wrap}.rb-colors button{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer}.rb-colors button[aria-pressed=true]{border-color:#fff;box-shadow:0 0 0 2px var(--neon,#00F0FF)}' +
    '.rb-preview{position:sticky;top:80px;background:#e9ecf1;border-radius:12px;padding:14px;overflow:auto;max-height:calc(100vh - 120px)}.rb-paper{box-shadow:0 6px 30px rgba(0,0,0,.25);margin:0 auto;max-width:820px;transform-origin:top center}' +
    '.rb-bar{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin-bottom:.8rem}.rb-saved{font-size:.8rem;color:var(--green,#2EFF6A)}.rb-tagin{display:flex;flex-wrap:wrap;gap:.3rem;margin:.3rem 0}.rb-tagin span{background:rgba(0,240,255,.12);border-radius:999px;padding:.1rem .55rem;font-size:.8rem}.rb-tagin button{background:none;border:0;color:inherit;cursor:pointer;padding:0 0 0 .3rem}' +
    '.rb-port{display:grid;gap:.35rem;max-height:50vh;overflow:auto}.rb-port label{display:flex;gap:.5rem;align-items:flex-start;padding:.4rem .5rem;border-radius:8px;background:rgba(255,255,255,.04)}' +
    /* Owner, 19 Nov: a roomier, easier editor: wider form, bigger fields and more breathing space; the preview scales to fit. */
    '.rb{grid-template-columns:minmax(440px,1.05fr) minmax(0,1fr);gap:1.6rem}.rb-panel{gap:1.1rem;max-height:calc(100vh - 130px);padding-right:.6rem}' +
    '.rb-panel details{padding:.9rem 1.15rem;border-radius:14px}.rb-panel summary{font-size:1rem;padding:.15rem 0}.rb-panel details[open]>summary{margin-bottom:.6rem}' +
    '.rb-panel label{font-size:.85rem;gap:.35rem;margin:.6rem 0}.rb-panel input,.rb-panel textarea,.rb-panel select{padding:.65rem .8rem;font-size:.95rem;border-radius:10px;line-height:1.45}' +
    '.rb-panel textarea{min-height:110px;resize:vertical}.rb-item{padding:.85rem 1rem;margin:.8rem 0;border-radius:12px}.rb-tpls{gap:.7rem}.rb-thumb{height:140px}' +
    '.rb-preview{padding:22px;top:70px;max-height:calc(100vh - 100px)}.rb-paper{zoom:.82}.rb-bar{margin-bottom:1.2rem;gap:.7rem}' +
    '@media (max-width:1400px){.rb-paper{zoom:.7}}' +
    '@media (max-width:1100px){.rb{grid-template-columns:1fr}.rb-panel{max-height:none}.rb-preview{position:static;max-height:none}.rb-paper{zoom:.75}}' +
    '@media (max-width:600px){.rb-paper{zoom:.45}}';
  var st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

  /* ---------- the builder page ---------- */
  var KEY = function (email) { return 'yojo_resume_builder_' + (email || 'me'); };
  function load(email, src) { try { var r = JSON.parse(localStorage.getItem(KEY(email))); if (r && r.v === 1) return r; } catch (e) {} return blank(src); }
  function save(email, r) { try { localStorage.setItem(KEY(email), JSON.stringify(r)); return true; } catch (e) { return false; } }

  function fieldHtml(sec, item, f) {
    var name = sec + '|' + item.id + '|' + f[0], v = item[f[0]] || '';
    return '<label>' + E(f[1]) + (f[2] === 'area' ? '<textarea rows="3" data-rb="' + E(name) + '">' + E(v) + '</textarea>' : '<input data-rb="' + E(name) + '" value="' + E(v) + '">') + '</label>';
  }
  function panel(r) {
    var tools = function (k, i, n) { return '<span class="rb-tools"><button type="button" class="btn btn-xs" data-up="' + k + '" title="Move up"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="btn btn-xs" data-down="' + k + '" title="Move down"' + (i < n - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="btn btn-xs" data-hide="' + k + '">' + (r.hidden[k] ? 'Show' : 'Hide') + '</button></span>'; };
    var P = r.personal;
    var out = '<details open><summary>🎨 Design</summary><div class="rb-tpls">' + TEMPLATES.map(function (t) { var c = JSON.parse(JSON.stringify(r)); c.template = t[0]; return '<button type="button" class="rb-tpl" data-tpl="' + t[0] + '" aria-pressed="' + (r.template === t[0]) + '" title="' + E(t[2]) + '"><div class="rb-thumb">' + render(c) + '</div><b>' + E(t[1]) + '</b></button>'; }).join('') + '</div>' +
      '<label>Accent colour</label><div class="rb-colors">' + COLORS.map(function (c) { return '<button type="button" data-color="' + c + '" style="background:' + c + '" aria-pressed="' + (r.accent === c) + '" aria-label="Colour ' + c + '"></button>'; }).join('') + '<input type="color" data-rbk="accent" value="' + E(r.accent) + '" style="width:34px;height:28px;padding:0" aria-label="Custom colour"></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.5rem"><label>Font<select data-rbk="font">' + FONTS.map(function (f) { return '<option value="' + E(f[0]) + '"' + (r.font === f[0] ? ' selected' : '') + '>' + f[1] + '</option>'; }).join('') + '</select></label>' +
      '<label>Text size<input type="range" min="9" max="12.5" step=".5" data-rbk="size" value="' + r.size + '"></label><label>Spacing<input type="range" min="1.1" max="1.7" step=".05" data-rbk="spacing" value="' + r.spacing + '"></label></div>' +
      '<label style="display:flex;gap:.4rem;align-items:center"><input type="checkbox" data-rbk="initials"' + (r.initials ? ' checked' : '') + ' style="width:auto"> Show initials badge</label></details>';
    out += '<details open><summary>👤 Personal details</summary>' + [['name', 'Full name'], ['headline', 'Headline (e.g. Aspiring SOC Analyst)'], ['email', 'Email'], ['phone', 'Phone'], ['city', 'City'], ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['website', 'Website / portfolio']].map(function (f) { return '<label>' + f[1] + '<input data-rbp="' + f[0] + '" value="' + E(P[f[0]]) + '"></label>'; }).join('') + '</details>';
    out += r.order.map(function (k, i) {
      var S = SECTIONS[k], title = (r.titles && r.titles[k]) || S.t, body;
      if (S.kind === 'text') body = '<textarea rows="5" data-rbt="' + k + '">' + E(r[k]) + '</textarea>';
      else if (S.kind === 'tags') body = '<div class="rb-tagin">' + (r[k] || []).map(function (t, j) { return '<span>' + E(t) + '<button type="button" data-untag="' + k + '|' + j + '" aria-label="Remove ' + E(t) + '">×</button></span>'; }).join('') + '</div><input data-tag="' + k + '" placeholder="Type and press Enter (or separate with commas)">';
      else body = (r[k] || []).map(function (it, j, arr) { return '<div class="rb-item"><div class="rb-tools"><button type="button" class="btn btn-xs" data-iup="' + k + '|' + j + '"' + (j ? '' : ' disabled') + '>↑</button><button type="button" class="btn btn-xs" data-idown="' + k + '|' + j + '"' + (j < arr.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="btn btn-xs" data-idel="' + k + '|' + j + '">Remove</button></div>' + S.f.map(function (f) { return fieldHtml(k, it, f); }).join('') + '</div>'; }).join('') + '<button type="button" class="btn btn-sm" data-add="' + k + '">+ Add ' + E(title.toLowerCase().replace(/s$/, '')) + '</button>';
      return '<details' + (r.hidden[k] ? '' : ' open') + ' data-secp="' + k + '"><summary>' + E(title) + (r.hidden[k] ? ' <span class="note">(hidden)</span>' : '') + tools(k, i, r.order.length) + '</summary><label>Section title<input data-rbtitle="' + k + '" value="' + E(title) + '"></label>' + body + '</details>';
    }).join('');
    return out;
  }

  /**
   * Opens the builder inside `root`. ctx: { email, source: Promise<src>, onSave(r)? }
   * src: { profile:{name,email,phone,city,headline,objective,skills[],certifications[],education{}}, courses[], labs[], projects[], internships[], certificates[] }
   */
  function mount(root, ctx) {
    root.innerHTML = '<p class="note">Loading your resume…</p>';
    Promise.resolve(ctx.source).then(function (src) {
      src = src || {};
      var r = load(ctx.email, src), dirty = false, timer = null;
      root.innerHTML = '<div class="rb-bar"><b style="font-size:1.1rem">📄 Resume builder</b><span class="note">Pick a design, edit on the left, the resume updates as you type.</span><span style="margin-left:auto;display:flex;gap:.4rem;flex-wrap:wrap"><button class="btn btn-sm" id="rbPortal">＋ Add from portal</button><button class="btn btn-sm" id="rbReset">Start again</button><button class="btn btn-sm" id="rbSave">Save</button><button class="btn btn-sm btn-primary" id="rbPrint">⬇ Print / Save as PDF</button></span><span class="rb-saved" id="rbSaved" aria-live="polite"></span></div>' +
        '<div class="rb"><form class="rb-panel" id="rbPanel" onsubmit="return false"></form><div class="rb-preview"><div class="rb-paper" id="rbPaper"></div></div></div>';
      var panelEl = root.querySelector('#rbPanel'), paper = root.querySelector('#rbPaper'), saved = root.querySelector('#rbSaved');
      var draw = function () { paper.innerHTML = render(r); };
      var redraw = function () { var open = {}; panelEl.querySelectorAll('details[data-secp]').forEach(function (d) { open[d.dataset.secp] = d.open; }); var y = panelEl.scrollTop; panelEl.innerHTML = panel(r); panelEl.querySelectorAll('details[data-secp]').forEach(function (d) { if (d.dataset.secp in open) d.open = open[d.dataset.secp]; }); panelEl.scrollTop = y; draw(); };
      var changed = function (full) { dirty = true; saved.textContent = ''; if (full) redraw(); else draw(); clearTimeout(timer); timer = setTimeout(doSave, 1500); };
      var doSave = function () { if (save(ctx.email, r)) { dirty = false; saved.textContent = '✓ Saved'; if (ctx.onSave) ctx.onSave(r); } };
      var find = function (sec, id) { return (r[sec] || []).find(function (x) { return x.id === id; }); };
      redraw();
      panelEl.addEventListener('input', function (e) {
        var t = e.target, d = t.dataset;
        if (d.rb) { var a = d.rb.split('|'), it = find(a[0], a[1]); if (it) { it[a[2]] = t.value; changed(); } }
        else if (d.rbp) { r.personal[d.rbp] = t.value; changed(); }
        else if (d.rbt) { r[d.rbt] = t.value; changed(); }
        else if (d.rbtitle) { r.titles = r.titles || {}; r.titles[d.rbtitle] = t.value; changed(); }
        else if (d.rbk) { r[d.rbk] = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : t.value; changed(t.type === 'color'); }
      });
      panelEl.addEventListener('change', function (e) { if (e.target.dataset.rbk === 'font') { r.font = e.target.value; changed(true); } if (e.target.dataset.rbk === 'initials') changed(true); });
      panelEl.addEventListener('keydown', function (e) {
        var k = e.target.dataset.tag; if (!k || (e.key !== 'Enter' && e.key !== ',')) return; e.preventDefault();
        e.target.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (x) { if (r[k].indexOf(x) < 0) r[k].push(x); });
        e.target.value = ''; changed(true); var n = panelEl.querySelector('[data-tag="' + k + '"]'); if (n) n.focus();
      });
      panelEl.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return; var d = b.dataset, i;
        if (b.closest('summary')) e.preventDefault();
        if (d.tpl) { r.template = d.tpl; return changed(true); }
        if (d.color) { r.accent = d.color; return changed(true); }
        if (d.up || d.down) { var k = d.up || d.down; i = r.order.indexOf(k); var j = i + (d.up ? -1 : 1); r.order.splice(j, 0, r.order.splice(i, 1)[0]); return changed(true); }
        if (d.hide) { r.hidden[d.hide] = !r.hidden[d.hide]; return changed(true); }
        if (d.add) { var it = { id: uid() }; SECTIONS[d.add].f.forEach(function (f) { it[f[0]] = ''; }); r[d.add].push(it); r.hidden[d.add] = false; changed(true); var last = panelEl.querySelectorAll('[data-secp="' + d.add + '"] .rb-item'); last = last[last.length - 1]; if (last) { var inp = last.querySelector('input'); if (inp) inp.focus(); } return; }
        var x = (d.idel || d.iup || d.idown || d.untag || '').split('|');
        if (d.idel) { r[x[0]].splice(+x[1], 1); return changed(true); }
        if (d.iup || d.idown) { i = +x[1]; var to = i + (d.iup ? -1 : 1); r[x[0]].splice(to, 0, r[x[0]].splice(i, 1)[0]); return changed(true); }
        if (d.untag) { r[x[0]].splice(+x[1], 1); return changed(true); }
      });
      root.querySelector('#rbSave').addEventListener('click', doSave);
      root.querySelector('#rbReset').addEventListener('click', function () { if (!confirm('Start again from your sign-up details? Your edits to this resume are cleared.')) return; r = blank(src); changed(true); });
      root.querySelector('#rbPrint').addEventListener('click', function () {
        var w = window.open('', '_blank'); if (!w) { alert('Allow pop-ups to print or save your resume as PDF.'); return; }
        w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Resume · ' + E(r.personal.name) + '</title><style>' + CSS + '@page{size:A4;margin:0}body{margin:0}.rv{min-height:auto}</style></head><body>' + render(r) + '</body></html>');
        w.document.close(); w.focus(); setTimeout(function () { w.print(); }, 350);
      });
      root.querySelector('#rbPortal').addEventListener('click', function () {
        var items = portalItems(src), have = {};
        Object.keys(SECTIONS).forEach(function (k) { if (SECTIONS[k].kind === 'list') r[k].forEach(function (x) { have[k + ':' + x.title] = 1; }); });
        var groups = { courses: 'Courses', labs: 'Labs cleared', projects: 'Projects', internships: 'Internships', certifications: 'Certificates' };
        var ov = document.createElement('div'); ov.className = 'overlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = '<div class="modal" style="max-width:560px;width:100%;display:grid;gap:.7rem"><div class="row"><h2 style="margin:0">Add from the portal</h2><button class="btn btn-sm" data-x>Close</button></div><p class="note">Pick what you did on Yojo Cyber Academy. Each one is added to the matching section, and you can edit it afterwards.</p>' +
          (items.length ? '<div class="rb-port">' + Object.keys(groups).map(function (g) { var l = items.filter(function (x) { return x.sec === g; }); return l.length ? '<b style="margin-top:.4rem">' + groups[g] + '</b>' + l.map(function (x, n) { var on = have[x.sec + ':' + x.item.title]; return '<label><input type="checkbox" value="' + items.indexOf(x) + '"' + (on ? ' checked disabled' : '') + ' style="width:auto"><span><b>' + E(x.label) + '</b><br><span class="note">' + E(x.sub) + (on ? ' · already on your resume' : '') + '</span></span></label>'; }).join('') : ''; }).join('') + '</div><div class="row" style="justify-content:flex-end;gap:.5rem"><button class="btn btn-sm" data-all>Select all</button><button class="btn btn-primary btn-sm" data-ok>Add to resume</button></div>'
            : '<p class="note">Nothing to add yet. Courses, cleared labs, portfolio projects and internships you complete on the portal appear here.</p>') + '</div>';
        document.body.appendChild(ov);
        ov.addEventListener('click', function (e) {
          if (e.target === ov || e.target.closest('[data-x]')) return ov.remove();
          if (e.target.closest('[data-all]')) ov.querySelectorAll('input:not(:disabled)').forEach(function (c) { c.checked = true; });
          if (e.target.closest('[data-ok]')) {
            var n = 0; ov.querySelectorAll('input:checked:not(:disabled)').forEach(function (c) { var x = items[+c.value], it = Object.assign({ id: uid() }, x.item); r[x.sec].push(it); r.hidden[x.sec] = false; n++; });
            ov.remove(); if (n) changed(true); if (window.toast) toast(n ? n + ' item' + (n === 1 ? '' : 's') + ' added to your resume.' : 'Nothing selected.');
          }
        });
      });
      window.addEventListener('beforeunload', function () { if (dirty) save(ctx.email, r); });
    }, function () { root.innerHTML = '<p class="note">Your resume could not be loaded. Refresh to try again.</p>'; });
  }

  window.YojoResume = { mount: mount, render: render, blank: blank, TEMPLATES: TEMPLATES };
})();
